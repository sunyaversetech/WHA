import { NextRequest, NextResponse } from "next/server";
import mongoose from "mongoose";
import { connectToDb } from "@/lib/db";
import { requireBusinessUser } from "@/server/lib/businessAuth";
import FeeInvoice from "@/server/models/FeeInvoice.model";
import { invoiceDetail } from "@/server/lib/feeInvoices";

// One of the acting business's invoices in full, for the printable page.
// Another business's invoice answers "not found", the same as one that
// doesn't exist. Owners and admins only.
// GET → { data: invoice } with supplier, recipient, lines and totals.

type RouteContext = { params: Promise<{ id: string }> };

const unauthorised = { webNotBusiness: { body: { error: "Unauthorized" }, status: 401 } };

export async function GET(req: NextRequest, { params }: RouteContext) {
  try {
    const auth = await requireBusinessUser(req, unauthorised);
    if (!auth.user) return auth.response;
    const { id } = await params;
    if (!mongoose.isValidObjectId(id)) return NextResponse.json({ error: "Invoice not found" }, { status: 404 });
    await connectToDb();
    const invoice = await FeeInvoice.findOne({ _id: id, business_id: auth.user.id }).lean();
    if (!invoice) return NextResponse.json({ error: "Invoice not found" }, { status: 404 });
    // The admin who issued it is WHA's own record, not the business's.
    const { issued_by_name: _admin, ...data } = invoiceDetail(invoice);
    void _admin;
    return NextResponse.json({ data });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || "Internal Server Error" }, { status: 500 });
  }
}
