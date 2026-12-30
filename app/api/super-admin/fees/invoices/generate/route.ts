import { NextResponse } from "next/server";
import { connectToDb } from "@/lib/db";
import logger from "@/lib/logger";
import { requireSuperAdmin } from "@/server/lib/superAdminAuth";
import { recordAudit } from "@/server/lib/audit";
import { cannotInvoiceReason, companyDetails, generateInvoices, isMonth } from "@/server/lib/feeInvoices";

// POST { month: "YYYY-MM" }: makes the invoices that are missing for a
// finished month, one for each business that had WHA fees on payouts paid in
// that month (super admins only). Safe to run again: businesses that already
// have their invoice are left alone.
// → { data: { month, created, already_issued, no_fee, fee_total, numbers }, message }
// 409 with a plain message when the month is not over, or when the company's
// legal name or ABN is not set in Platform settings.

export async function POST(req: Request) {
  try {
    const auth = await requireSuperAdmin({ superOnly: true });
    if (!auth.ok) return auth.response;

    const body = await req.json().catch(() => null);
    const month = body && typeof body === "object" ? (body as Record<string, unknown>).month : null;
    if (!isMonth(month)) return NextResponse.json({ error: "Choose a month, such as 2026-07", field: "month" }, { status: 400 });

    await connectToDb();
    const now = new Date();
    const company = await companyDetails();
    const reason = cannotInvoiceReason(month, company, now);
    if (reason) return NextResponse.json({ error: reason, code: "CANNOT_INVOICE" }, { status: 409 });

    const result = await generateInvoices(month, company, auth, now);
    logger.info({ admin: auth.adminId, ...result, numbers: result.numbers.length }, "Admin generated WHA fee invoices");
    if (result.created > 0) {
      await recordAudit(auth, {
        area: "money",
        action: "fee_invoice.generate",
        target: { type: "invoice_month", id: month, label: month },
        summary: `Issued ${result.created} invoice${result.created === 1 ? "" : "s"} for WHA fees in ${month}, A$${result.fee_total.toFixed(2)} in total`,
        details: {
          month,
          created: result.created,
          already_issued: result.already_issued,
          no_fee: result.no_fee,
          fee_total: result.fee_total,
          gst_registered: company.gst_registered,
          first_number: result.numbers[0],
          last_number: result.numbers[result.numbers.length - 1],
        },
      });
    }
    const message =
      result.created > 0
        ? `${result.created} invoice${result.created === 1 ? "" : "s"} issued`
        : result.already_issued > 0
          ? "Every invoice for that month was already issued"
          : "No business had WHA fees on payouts paid in that month";
    return NextResponse.json({ data: result, message }, { status: result.created > 0 ? 201 : 200 });
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || "Internal Server Error" }, { status: 500 });
  }
}
