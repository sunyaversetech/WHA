import { NextRequest, NextResponse } from "next/server";
import mongoose from "mongoose";
import { connectToDb } from "@/lib/db";
import { requireSuperAdmin } from "@/server/lib/superAdminAuth";
import { recordAudit } from "@/server/lib/audit";
import Business from "@/server/models/Business.model";
import FeeOverride from "@/server/models/FeeOverride.model";
import { WHA_FEE_PERCENT } from "@/server/lib/payouts";
import { MAX_OVERRIDE_RATE, overrideStatus, rateToPercent } from "@/server/lib/fees";
import { addDays, dayStart, localDate } from "@/server/lib/feedTime";
import { isRealDate } from "@/lib/platform-settings";

// Special WHA fee rates: a rate for one business that replaces the default
// for a period (super admins only).
// GET  ?status=current|ended&page=1&per_page=25
//      → { data: [rate], page, per_page, total, total_pages, default_fee_percent }
//      "current" is rates in force now or due to start; "ended" is the rest.
// POST { business_id, rate, reason, starts_on?, ends_on? } → { data: rate } (201)
//      rate       a fraction from 0 to 0.2 (0.03 is 3%), whole basis points
//      starts_on  YYYY-MM-DD (Sydney), today or later; left out: from now
//      ends_on    YYYY-MM-DD, the last day the rate applies; left out: no end
//      A business can have one special rate at a time: a new one is refused
//      while another is in force or scheduled over the same days.

const TZ = "Australia/Sydney";
const MAX_PER_PAGE = 50;

const invalid = (field: string, message: string) => NextResponse.json({ error: message, field }, { status: 400 });
const iso = (d: unknown) => (d ? new Date(d as Date).toISOString() : null);

function view(o: any, now: Date) {
  return {
    id: String(o._id),
    business_id: String(o.business_id),
    business_name: (o.business_name as string) || "",
    rate: o.rate as number,
    rate_percent: rateToPercent(o.rate),
    reason: o.reason as string,
    starts_at: iso(o.starts_at)!,
    ends_at: iso(o.ends_at),
    // The last Sydney day the rate applies (ends_at is the instant after it).
    last_day: o.ends_at ? localDate(new Date(new Date(o.ends_at).getTime() - 1), TZ) : null,
    status: overrideStatus(o, now),
    created_by_name: (o.created_by_name as string) || "",
    created_at: iso(o.created_at),
    ended_early_at: iso(o.ended_at),
    ended_by_name: (o.ended_by_name as string) || "",
  };
}

export async function GET(req: NextRequest) {
  try {
    const auth = await requireSuperAdmin({ superOnly: true });
    if (!auth.ok) return auth.response;
    const q = req.nextUrl.searchParams;
    const status = q.get("status") === "ended" ? "ended" : "current";
    const page = Math.max(1, Math.floor(Number(q.get("page")) || 1));
    const perPage = Math.min(MAX_PER_PAGE, Math.max(1, Math.floor(Number(q.get("per_page")) || 25)));

    await connectToDb();
    const now = new Date();
    const filter =
      status === "ended"
        ? { $or: [{ ended_at: { $ne: null, $lte: now } }, { ends_at: { $ne: null, $lte: now } }] }
        : { $and: [{ $or: [{ ended_at: null }, { ended_at: { $gt: now } }] }, { $or: [{ ends_at: null }, { ends_at: { $gt: now } }] }] };
    const [total, rows] = await Promise.all([
      FeeOverride.countDocuments(filter),
      FeeOverride.find(filter)
        .sort({ starts_at: -1, _id: -1 })
        .skip((page - 1) * perPage)
        .limit(perPage)
        .lean<any[]>(),
    ]);
    return NextResponse.json({
      data: rows.map((o) => view(o, now)),
      page,
      per_page: perPage,
      total,
      total_pages: Math.max(1, Math.ceil(total / perPage)),
      default_fee_percent: WHA_FEE_PERCENT,
    });
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || "Internal Server Error" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const auth = await requireSuperAdmin({ superOnly: true });
    if (!auth.ok) return auth.response;

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) return invalid("body", "Send a JSON object");
    const { business_id, rate, reason, starts_on, ends_on } = body as Record<string, unknown>;

    if (typeof business_id !== "string" || !mongoose.isValidObjectId(business_id)) return invalid("business_id", "Choose a business");
    if (typeof rate !== "number" || !Number.isFinite(rate) || rate < 0 || rate > MAX_OVERRIDE_RATE) {
      return invalid("rate", `The rate must be from 0% to ${rateToPercent(MAX_OVERRIDE_RATE)}%`);
    }
    // Whole basis points only (two decimals of a percent), so the percent shown is the percent charged.
    const cleanRate = Math.round(rate * 10000) / 10000;
    if (Math.abs(cleanRate - rate) > 1e-9) return invalid("rate", "Use at most two decimal places, such as 3.25%");
    const why = typeof reason === "string" ? reason.trim() : "";
    if (why.length < 3 || why.length > 300) return invalid("reason", "Give a reason of 3 to 300 characters");

    const now = new Date();
    const today = localDate(now, TZ);
    let startsAt = now;
    if (starts_on !== undefined && starts_on !== null && starts_on !== "") {
      if (typeof starts_on !== "string" || !isRealDate(starts_on)) return invalid("starts_on", "The start date is not valid");
      if (starts_on < today) return invalid("starts_on", "The start date can’t be in the past");
      if (starts_on > today) startsAt = dayStart(starts_on, TZ);
    }
    let endsAt: Date | null = null;
    if (ends_on !== undefined && ends_on !== null && ends_on !== "") {
      if (typeof ends_on !== "string" || !isRealDate(ends_on)) return invalid("ends_on", "The end date is not valid");
      endsAt = dayStart(addDays(ends_on, 1), TZ);
      if (endsAt <= startsAt || endsAt <= now) return invalid("ends_on", "The end date must be on or after the start date");
    }

    await connectToDb();
    const business: any = await Business.findById(business_id).select("business_name").lean();
    if (!business) return NextResponse.json({ error: "Business not found", field: "business_id" }, { status: 404 });

    // One special rate at a time: refuse one that overlaps another that has
    // not ended.
    const clash: any = await FeeOverride.findOne({
      business_id,
      $and: [
        { $or: [{ ended_at: null }, { ended_at: { $gt: now } }] },
        { $or: [{ ends_at: null }, { ends_at: { $gt: startsAt } }] },
        ...(endsAt ? [{ starts_at: { $lt: endsAt } }] : []),
      ],
    })
      .select("rate starts_at ends_at")
      .lean();
    if (clash) {
      return NextResponse.json(
        {
          error: `This business already has a special rate of ${rateToPercent(clash.rate)}% over those days. End that one first, or choose dates that don’t overlap.`,
          field: "business_id",
          code: "OVERLAPS",
        },
        { status: 409 },
      );
    }

    const created = await FeeOverride.create({
      business_id,
      business_name: business.business_name ?? "",
      rate: cleanRate,
      reason: why,
      starts_at: startsAt,
      ends_at: endsAt,
      created_by: auth.adminId,
      created_by_name: auth.name || auth.email,
    });
    const row = view(created.toObject(), now);

    await recordAudit(auth, {
      area: "money",
      action: "fee_rate.add",
      target: { type: "business", id: business_id, label: business.business_name ?? null },
      summary: `Set a special WHA fee of ${row.rate_percent}% (default ${WHA_FEE_PERCENT}%)${row.last_day ? ` until ${row.last_day}` : ""}: ${why}`,
      details: { override_id: row.id, before: { fee_percent: WHA_FEE_PERCENT }, after: { fee_percent: row.rate_percent }, starts_at: row.starts_at, ends_at: row.ends_at, reason: why },
    });
    return NextResponse.json({ data: row, message: "Special rate added" }, { status: 201 });
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || "Internal Server Error" }, { status: 500 });
  }
}
