import { NextRequest, NextResponse } from "next/server";
import { connectToDb } from "@/lib/db";
import { toCsv, type CsvCell } from "@/lib/csv";
import AuditLog from "@/server/models/AuditLog.model";
import { requireSuperAdmin } from "@/server/lib/superAdminAuth";
import { auditFilters, auditRow } from "@/server/lib/auditQuery";
import { DEFAULT_TZ, localDate } from "@/server/lib/feedTime";

// The audit log as a CSV file, for the same filters as the list
// (?area=&search=&from=&to=), newest first. At most MAX_ROWS lines: the
// X-Total-Count header says how many matched, X-Row-Count how many were sent.
// Cells are made safe for spreadsheets by lib/csv.ts (text starting with
// = + - or @ is not run as a formula).

const MAX_ROWS = 5000;

const sydneyTime = new Intl.DateTimeFormat("en-AU", {
  timeZone: DEFAULT_TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
});

export async function GET(req: NextRequest) {
  try {
    const auth = await requireSuperAdmin();
    if (!auth.ok) return auth.response;

    const f = auditFilters(req.nextUrl.searchParams, auth.role);
    if (!f.ok) return NextResponse.json({ error: f.message, field: f.field }, { status: 400 });

    await connectToDb();
    const [total, found] = await Promise.all([
      AuditLog.countDocuments(f.filter),
      AuditLog.find(f.filter).sort({ created_at: -1, _id: -1 }).limit(MAX_ROWS).lean<any[]>(),
    ]);

    const rows: CsvCell[][] = [
      ["When (Sydney time)", "When (UTC)", "Admin", "Admin email", "Area", "Action", "On (type)", "On", "On (ID)", "Summary", "Details"],
    ];
    for (const e of found.map(auditRow)) {
      rows.push([
        sydneyTime.format(new Date(e.created_at)),
        e.created_at,
        e.admin.name,
        e.admin.email,
        e.area,
        e.action,
        e.target.type,
        e.target.label,
        e.target.id,
        e.summary,
        e.details ? JSON.stringify(e.details) : "",
      ]);
    }

    const filename = `wha-audit-log-${f.area}-${localDate(new Date(), DEFAULT_TZ)}.csv`;
    // The BOM lets Excel read accents correctly.
    return new NextResponse("\uFEFF" + toCsv(rows), {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
        "X-Total-Count": String(total),
        "X-Row-Count": String(found.length),
      },
    });
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || "Internal Server Error" }, { status: 500 });
  }
}
