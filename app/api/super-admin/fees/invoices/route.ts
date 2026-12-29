import { NextRequest, NextResponse } from "next/server";
import { connectToDb } from "@/lib/db";
import { requireSuperAdmin } from "@/server/lib/superAdminAuth";
import FeeInvoice from "@/server/models/FeeInvoice.model";
import { invoiceSummary, isMonth } from "@/server/lib/feeInvoices";

// Invoices issued for WHA fees (super admins only).
// GET ?month=YYYY-MM&search=&page=1&per_page=25
//   → { data: [invoice], totals: { count, fee_total, gst_included }, page,
//       per_page, total, total_pages }
//   search matches the invoice number or the business name on the invoice.
//   totals are for the same filter, across all its pages.

const MAX_PER_PAGE = 50;
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const money = (v: unknown) => Math.round((Number(v) || 0) * 100) / 100;

export async function GET(req: NextRequest) {
  try {
    const auth = await requireSuperAdmin({ superOnly: true });
    if (!auth.ok) return auth.response;
    const q = req.nextUrl.searchParams;
    const month = q.get("month") ?? "";
    if (month && !isMonth(month)) return NextResponse.json({ error: "month must look like 2026-07", field: "month" }, { status: 400 });
    const search = (q.get("search") ?? "").trim().slice(0, 80);
    const page = Math.max(1, Math.floor(Number(q.get("page")) || 1));
    const perPage = Math.min(MAX_PER_PAGE, Math.max(1, Math.floor(Number(q.get("per_page")) || 25)));

    await connectToDb();
    const filter: Record<string, unknown> = {};
    if (month) filter.month = month;
    if (search) {
      const rx = new RegExp(esc(search), "i");
      filter.$or = [{ number: rx }, { "recipient.name": rx }];
    }
    const [sums, rows] = await Promise.all([
      FeeInvoice.aggregate([{ $match: filter }, { $group: { _id: null, count: { $sum: 1 }, fee: { $sum: "$fee_total" }, gst: { $sum: "$gst_included" } } }]),
      FeeInvoice.find(filter)
        .sort({ month: -1, number: -1 })
        .skip((page - 1) * perPage)
        .limit(perPage)
        .lean<any[]>(),
    ]);
    const total = sums[0]?.count ?? 0;
    return NextResponse.json({
      data: rows.map(invoiceSummary),
      totals: { count: total, fee_total: money(sums[0]?.fee), gst_included: money(sums[0]?.gst) },
      page,
      per_page: perPage,
      total,
      total_pages: Math.max(1, Math.ceil(total / perPage)),
    });
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || "Internal Server Error" }, { status: 500 });
  }
}
