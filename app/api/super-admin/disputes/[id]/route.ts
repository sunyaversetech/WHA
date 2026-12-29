import { NextResponse } from "next/server";
import { connectToDb } from "@/lib/db";
import { requireSuperAdmin } from "@/server/lib/superAdminAuth";
import DisputeCase from "@/server/models/DisputeCase.model";
import { adminCaseDetail, isOid } from "@/server/lib/disputes";

// GET: one case with its conversation, what is recorded about the booking or
// order, and what a refund decision can do from here.

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireSuperAdmin();
    if (!auth.ok) return auth.response;
    const { id } = await params;
    if (!isOid(id)) return NextResponse.json({ error: "Case not found" }, { status: 404 });

    await connectToDb();
    const c: any = await DisputeCase.findById(id).lean();
    if (!c) return NextResponse.json({ error: "Case not found" }, { status: 404 });
    return NextResponse.json({ data: await adminCaseDetail(c, auth.role) });
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || "Internal Server Error" }, { status: 500 });
  }
}
