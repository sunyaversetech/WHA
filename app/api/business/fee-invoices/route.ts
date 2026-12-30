import { NextRequest, NextResponse } from "next/server";
import { connectToDb } from "@/lib/db";
import { requireBusinessUser } from "@/server/lib/businessAuth";
import FeeInvoice from "@/server/models/FeeInvoice.model";
import { invoiceSummary } from "@/server/lib/feeInvoices";

// The acting business's own invoices for WHA fees, newest first. Owners and
// admins only (requireBusinessUser's default roles).
// GET → { data: [{ id, number, month, period_from, period_to, fee_total,
//                  gst_included, gst_registered, payouts, issued_at, … }] }

const MAX = 120;
const unauthorised = { webNotBusiness: { body: { error: "Unauthorized" }, status: 401 } };

export async function GET(req: NextRequest) {
  try {
    const auth = await requireBusinessUser(req, unauthorised);
    if (!auth.user) return auth.response;
    await connectToDb();
    const rows = await FeeInvoice.find({ business_id: auth.user.id }).sort({ month: -1 }).limit(MAX).lean<any[]>();
    return NextResponse.json({ data: rows.map(invoiceSummary) });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || "Internal Server Error" }, { status: 500 });
  }
}
