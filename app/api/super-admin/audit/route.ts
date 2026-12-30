import { NextRequest, NextResponse } from "next/server";
import { connectToDb } from "@/lib/db";
import AuditLog, { AUDIT_AREAS } from "@/server/models/AuditLog.model";
import { requireSuperAdmin } from "@/server/lib/superAdminAuth";
import { auditFilters, auditRow } from "@/server/lib/auditQuery";

// The audit log: one line per admin action, newest first. Read-only; nothing
// here (or anywhere in the app) edits or deletes a line.
// GET ?area=all|accounts|money|content|settings&search=&from=YYYY-MM-DD&to=YYYY-MM-DD&page=1&per_page=25
//   counts  lines per area for the current search and dates (not the tab)
//   areas   the areas this admin's role may see
//   data    the lines on this page
// Both roles may open it; the limited role only sees accounts and content.

const MAX_PER_PAGE = 100;

export async function GET(req: NextRequest) {
  try {
    const auth = await requireSuperAdmin();
    if (!auth.ok) return auth.response;

    const q = req.nextUrl.searchParams;
    const f = auditFilters(q, auth.role);
    if (!f.ok) return NextResponse.json({ error: f.message, field: f.field }, { status: 400 });
    const page = Math.max(1, Math.floor(Number(q.get("page")) || 1));
    const perPage = Math.min(MAX_PER_PAGE, Math.max(1, Math.floor(Number(q.get("per_page")) || 25)));

    await connectToDb();
    const [byArea, total, rows] = await Promise.all([
      AuditLog.aggregate<{ _id: string; n: number }>([{ $match: f.base }, { $group: { _id: "$area", n: { $sum: 1 } } }]),
      AuditLog.countDocuments(f.filter),
      AuditLog.find(f.filter)
        .sort({ created_at: -1, _id: -1 })
        .skip((page - 1) * perPage)
        .limit(perPage)
        .lean<any[]>(),
    ]);

    const counts: Record<string, number> = { all: 0 };
    for (const a of AUDIT_AREAS) counts[a] = 0;
    for (const g of byArea) {
      if (g._id in counts) counts[g._id] = g.n;
      counts.all += g.n;
    }

    return NextResponse.json({
      counts,
      areas: f.areas,
      data: rows.map(auditRow),
      page,
      per_page: perPage,
      total,
      total_pages: Math.max(1, Math.ceil(total / perPage)),
    });
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || "Internal Server Error" }, { status: 500 });
  }
}
