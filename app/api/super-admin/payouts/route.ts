import { NextRequest, NextResponse } from "next/server";
import mongoose from "mongoose";
import { connectToDb } from "@/lib/db";
import logger from "@/lib/logger";
import { requireSuperAdmin } from "@/server/lib/superAdminAuth";
import Payout from "@/server/models/Payout.model";
import Business from "@/server/models/Business.model";
import type {
  AdminPayout,
  AdminPayoutsResponse,
  PayoutFilter,
  PayoutStatus,
  PayoutTotal,
} from "@/components/SuperAdmin/Payouts/types";

// Read-only list for the console's "Payouts": the weekly payouts made to
// businesses (server/lib/payouts.ts writes them), newest first.
// GET ?status=all|pending|paid|failed&search=&page=&per_page=

const STATUSES: PayoutStatus[] = ["pending", "paid", "failed"];
const MAX_PER_PAGE = 50;
const MAX_PAGE = 1000;
const MATCH_CAP = 500;

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const whole = (raw: string | null, fallback: number, max: number) => {
  const n = parseInt(raw ?? "", 10);
  return Number.isFinite(n) && n >= 1 ? Math.min(n, max) : fallback;
};
// Amounts are stored in A$; sums of them are rounded back to cents.
const money = (v: unknown) => Math.round((Number(v) || 0) * 100) / 100;
const isOid = (v: unknown) => /^[a-f0-9]{24}$/i.test(String(v));

async function byStatus(match: Record<string, unknown>): Promise<Record<PayoutStatus, PayoutTotal>> {
  const rows: any[] = await Payout.aggregate([
    { $match: match },
    { $group: { _id: "$status", count: { $sum: 1 }, gross: { $sum: "$gross" }, fee: { $sum: "$fee" }, amount: { $sum: "$amount" } } },
  ]);
  const out = Object.fromEntries(STATUSES.map((s) => [s, { count: 0, gross: 0, fee: 0, amount: 0 }])) as Record<PayoutStatus, PayoutTotal>;
  for (const r of rows) {
    if (STATUSES.includes(r._id)) out[r._id as PayoutStatus] = { count: r.count, gross: money(r.gross), fee: money(r.fee), amount: money(r.amount) };
  }
  return out;
}

export async function GET(req: NextRequest) {
  const auth = await requireSuperAdmin({ superOnly: true });
  if (!auth.ok) return auth.response;

  const q = req.nextUrl.searchParams;
  const statusParam = q.get("status") as PayoutStatus | null;
  const status: PayoutFilter = statusParam && STATUSES.includes(statusParam) ? statusParam : "all";
  const search = (q.get("search") ?? "").trim().slice(0, 80);
  const page = whole(q.get("page"), 1, MAX_PAGE);
  const perPage = whole(q.get("per_page"), 25, MAX_PER_PAGE);

  try {
    await connectToDb();

    // Search is by business name (or a payout's id, pasted whole).
    let match: Record<string, unknown> = {};
    if (search) {
      const named = await Business.find({ business_name: new RegExp(esc(search), "i") }).select("_id").limit(MATCH_CAP).lean<any[]>();
      // Payout.business_id is a string, not an ObjectId.
      const or: Record<string, unknown>[] = [{ business_id: { $in: named.map((b) => String(b._id)) } }];
      if (isOid(search)) or.push({ _id: new mongoose.Types.ObjectId(search) });
      match = { $or: or };
    }

    const [totals, rows] = await Promise.all([
      byStatus({}),
      Payout.find(status === "all" ? match : { ...match, status })
        // Only each item's type is read (to count bookings and tickets).
        .select("business_id week status gross fee amount items.type transfer_id error paid_at created_at")
        .sort({ created_at: -1, _id: -1 })
        .skip((page - 1) * perPage)
        .limit(perPage)
        .lean<any[]>(),
    ]);
    const found = search ? await byStatus(match) : totals;
    const counts: Record<PayoutFilter, number> = {
      all: STATUSES.reduce((n, s) => n + found[s].count, 0),
      pending: found.pending.count,
      paid: found.paid.count,
      failed: found.failed.count,
    };

    const bizIds = [...new Set(rows.map((p) => String(p.business_id)).filter(isOid))];
    const businesses = bizIds.length
      ? await Business.find({ _id: { $in: bizIds } }).select("business_name slug").lean<any[]>()
      : [];
    const bizOf = new Map(businesses.map((b) => [String(b._id), b]));

    const data = rows.map((p): AdminPayout => {
      const b = bizOf.get(String(p.business_id));
      const items: { type?: string }[] = p.items ?? [];
      return {
        id: String(p._id),
        business: b ? { id: String(b._id), name: b.business_name, slug: b.slug ?? null } : null,
        week: p.week,
        items: {
          bookings: items.filter((i) => i.type === "booking").length,
          tickets: items.filter((i) => i.type === "ticket").length,
        },
        gross: money(p.gross),
        fee: money(p.fee),
        amount: money(p.amount),
        status: p.status,
        transfer_id: p.transfer_id ?? null,
        error: p.error ?? null,
        created_at: new Date(p.created_at).toISOString(),
        paid_at: p.paid_at ? new Date(p.paid_at).toISOString() : null,
      };
    });

    const total = counts[status];
    const body: AdminPayoutsResponse = { data, totals, counts, page, per_page: perPage, total, total_pages: Math.max(1, Math.ceil(total / perPage)) };
    return NextResponse.json(body);
  } catch (err) {
    logger.error({ err }, "Failed to list payouts for the admin console");
    return NextResponse.json({ error: "Couldn't load payouts" }, { status: 500 });
  }
}
