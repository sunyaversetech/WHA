import { NextRequest, NextResponse } from "next/server";
import mongoose from "mongoose";
import { connectToDb } from "@/lib/db";
import User from "@/server/models/Auth.model";
import PointsEntry from "@/server/models/PointsEntry.model";
import { requireSuperAdmin } from "@/server/lib/superAdminAuth";
import { ADJUSTMENT_SOURCE, ledgerTotals } from "@/server/lib/points";

// The reward points ledger for the admin console.
// GET ?search=&kind=earn|spend|adjustment&page=1&per_page=25
//   totals   over the whole ledger (never narrowed by the filters)
//   data     ledger entries, newest first, each with its customer
// "adjustment" is not a ledger kind of its own: it picks the earn and spend
// entries an admin wrote by hand (source_type "adjustment").

const KINDS = ["earn", "spend", "adjustment"] as const;
const MAX_PER_PAGE = 50;
// A search that matches more customers than this is narrowed to the first ones.
const MAX_SEARCH_USERS = 1000;

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const displayName = (u: any) => u?.name || [u?.first_name, u?.last_name].filter(Boolean).join(" ") || null;

/** How an entry stands now, in words the console shows. */
function stateOf(e: any, now: Date): "pending" | "landed" | "void" | "held" | "spent" | "released" {
  if (e.kind === "earn") return e.status === "void" ? "void" : new Date(e.lands_at) > now ? "pending" : "landed";
  return e.status;
}

export async function GET(req: NextRequest) {
  try {
    const auth = await requireSuperAdmin({ superOnly: true });
    if (!auth.ok) return auth.response;

    const q = req.nextUrl.searchParams;
    const search = (q.get("search") ?? "").trim().slice(0, 100);
    const kind = q.get("kind") ?? "";
    if (kind && !KINDS.includes(kind as (typeof KINDS)[number])) {
      return NextResponse.json({ error: `kind must be one of: ${KINDS.join(", ")}` }, { status: 400 });
    }
    const page = Math.max(1, Math.floor(Number(q.get("page")) || 1));
    const perPage = Math.min(MAX_PER_PAGE, Math.max(1, Math.floor(Number(q.get("per_page")) || 25)));

    await connectToDb();
    const now = new Date();

    const filter: Record<string, unknown> = {};
    if (kind === "adjustment") filter.source_type = ADJUSTMENT_SOURCE;
    else if (kind) filter.kind = kind;
    if (search) {
      const rx = new RegExp(escapeRegex(search), "i");
      const matches = await User.find({ $or: [{ name: rx }, { email: rx }, { first_name: rx }, { last_name: rx }] })
        .select("_id")
        .limit(MAX_SEARCH_USERS)
        .lean<any[]>();
      filter.user_id = { $in: matches.map((u) => u._id) };
    }

    const [totals, total, entries] = await Promise.all([
      ledgerTotals(now),
      PointsEntry.countDocuments(filter),
      PointsEntry.find(filter)
        .sort({ created_at: -1, _id: -1 })
        .skip((page - 1) * perPage)
        .limit(perPage)
        .lean<any[]>(),
    ]);

    // One query for every customer and admin on this page.
    const ids = [...new Set(entries.flatMap((e) => [e.user_id, e.adjusted_by]).filter(Boolean).map(String))];
    const people = ids.length
      ? await User.find({ _id: { $in: ids.map((id) => new mongoose.Types.ObjectId(id)) } })
          .select("name first_name last_name email image")
          .lean<any[]>()
      : [];
    const byId = new Map(people.map((u) => [String(u._id), u]));

    const data = entries.map((e) => {
      const customer = byId.get(String(e.user_id));
      const admin = e.adjusted_by ? byId.get(String(e.adjusted_by)) : null;
      return {
        id: String(e._id),
        // Null when the account no longer exists.
        customer: customer
          ? { id: String(customer._id), name: displayName(customer), email: customer.email ?? null, image: customer.image ?? null }
          : null,
        user_id: String(e.user_id),
        kind: e.kind as "earn" | "spend",
        adjustment: e.source_type === ADJUSTMENT_SOURCE,
        status: e.status as string,
        state: stateOf(e, now),
        // Signed: spends are negative.
        points: e.kind === "spend" ? -e.pts : e.pts,
        title: e.title as string,
        sub: e.sub ?? null,
        source_type: e.source_type as string,
        note: e.note ?? null,
        adjusted_by: e.adjusted_by ? { id: String(e.adjusted_by), name: displayName(admin), email: admin?.email ?? null } : null,
        created_at: new Date(e.created_at).toISOString(),
        lands_at: e.kind === "earn" ? new Date(e.lands_at).toISOString() : null,
      };
    });

    return NextResponse.json({
      totals,
      data,
      page,
      per_page: perPage,
      total,
      total_pages: Math.max(1, Math.ceil(total / perPage)),
    });
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || "Internal Server Error" }, { status: 500 });
  }
}
