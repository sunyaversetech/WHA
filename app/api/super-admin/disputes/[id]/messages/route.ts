import { NextResponse } from "next/server";
import { connectToDb } from "@/lib/db";
import { requireSuperAdmin } from "@/server/lib/superAdminAuth";
import { recordAudit } from "@/server/lib/audit";
import DisputeCase from "@/server/models/DisputeCase.model";
import { MESSAGE_MAX, adminCaseDetail, isOid, tellBusiness, tellCustomer } from "@/server/lib/disputes";

// POST { text, to: "customer" | "business" | "internal" }: an admin writes on
// a case. A message to the customer or the business is also sent to their
// in-app inbox. "internal" is a note only admins see.

const TO = ["customer", "business", "internal"] as const;
type To = (typeof TO)[number];
const invalid = (field: string, message: string) => NextResponse.json({ error: message, field }, { status: 400 });

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireSuperAdmin();
    if (!auth.ok) return auth.response;
    const { id } = await params;
    if (!isOid(id)) return NextResponse.json({ error: "Case not found" }, { status: 404 });

    const body = await req.json().catch(() => null);
    const text = typeof body?.text === "string" ? body.text.trim() : "";
    const to = body?.to as To;
    if (!TO.includes(to)) return invalid("to", `to must be one of: ${TO.join(", ")}`);
    if (text.length < 1 || text.length > MESSAGE_MAX) return invalid("text", `Write a message of up to ${MESSAGE_MAX.toLocaleString("en-AU")} characters`);

    await connectToDb();
    const current: any = await DisputeCase.findById(id).select("customer_id business_id case_number").lean();
    if (!current) return NextResponse.json({ error: "Case not found" }, { status: 404 });
    if (to === "customer" && !current.customer_id) return invalid("to", "This case has no WHA customer account to write to");
    if (to === "business" && !current.business_id) return invalid("to", "This case has no business to write to");

    const after: any = await DisputeCase.findByIdAndUpdate(
      id,
      { $push: { messages: { from: "admin", to, author_id: auth.adminId, author_name: auth.name || auth.email || "WHA admin", text, at: new Date() } } },
      { returnDocument: "after" },
    ).lean();
    if (!after) return NextResponse.json({ error: "Case not found" }, { status: 404 });

    // The inbox notice. False when it could not be stored; the message is still on the case.
    let delivered: boolean | null = null;
    if (to === "customer") delivered = await tellCustomer(after, `WHA wrote about your refund request ${after.case_number}`, text);
    else if (to === "business") delivered = await tellBusiness(after, `WHA wrote about case ${after.case_number}`, text);

    await recordAudit(auth, {
      area: "money",
      action: to === "internal" ? "dispute.note" : "dispute.message",
      target: { type: "dispute", id, label: after.case_number },
      summary: to === "internal" ? `Added a note to ${after.case_number}` : `Wrote to the ${to} on ${after.case_number}`,
      details: { to, text: text.slice(0, 300), delivered },
    });
    return NextResponse.json({ data: await adminCaseDetail(after, auth.role), delivered, message: to === "internal" ? "Note added" : "Message sent" }, { status: 201 });
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || "Internal Server Error" }, { status: 500 });
  }
}
