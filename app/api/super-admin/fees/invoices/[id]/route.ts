import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { connectToDb } from "@/lib/db";
import { requireSuperAdmin } from "@/server/lib/superAdminAuth";
import FeeInvoice from "@/server/models/FeeInvoice.model";
import { invoiceDetail } from "@/server/lib/feeInvoices";

// GET: one issued invoice in full, for the printable page (super admins only).
// → { data: invoice } with supplier, recipient, lines and totals.

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: RouteContext) {
  try {
    const auth = await requireSuperAdmin({ superOnly: true });
    if (!auth.ok) return auth.response;
    const { id } = await params;
    if (!mongoose.isValidObjectId(id)) return NextResponse.json({ error: "Invoice not found" }, { status: 404 });
    await connectToDb();
    const invoice = await FeeInvoice.findById(id).lean();
    if (!invoice) return NextResponse.json({ error: "Invoice not found" }, { status: 404 });
    return NextResponse.json({ data: invoiceDetail(invoice) });
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || "Internal Server Error" }, { status: 500 });
  }
}
