import { NextResponse } from "next/server";
import { connectToDb } from "@/lib/db";
import { requireSuperAdmin } from "@/server/lib/superAdminAuth";
import { recordAudit } from "@/server/lib/audit";
import DisputeCase from "@/server/models/DisputeCase.model";
import { adminCaseDetail, isOid } from "@/server/lib/disputes";

// POST { status: "open" } or { status: "waiting", waiting_on: "customer" | "business" }
// Moves a case that is not resolved between "open" and "waiting on someone".
// Resolving is done by deciding (refund requests) or by the bank (chargebacks).

const invalid = (field: string, message: string) => NextResponse.json({ error: message, field }, { status: 400 });

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireSuperAdmin();
    if (!auth.ok) return auth.response;
    const { id } = await params;
    if (!isOid(id)) return NextResponse.json({ error: "Case not found" }, { status: 404 });

    const body = await req.json().catch(() => null);
    const status = body?.status;
    const waitingOn = body?.waiting_on;
    if (status !== "open" && status !== "waiting") return invalid("status", "status must be open or waiting");
    if (status === "waiting" && waitingOn !== "customer" && waitingOn !== "business") {
      return invalid("waiting_on", "Say who the case is waiting on: customer or business");
    }

    await connectToDb();
    const who = auth.name || auth.email || "An admin";
    const after: any = await DisputeCase.findOneAndUpdate(
      { _id: id, status: { $ne: "resolved" } },
      {
        $set: { status, waiting_on: status === "waiting" ? waitingOn : null },
        $push: {
          messages: {
            from: "system",
            to: "internal",
            text: status === "waiting" ? `${who} marked this as waiting on the ${waitingOn}.` : `${who} moved this back to open.`,
            at: new Date(),
          },
        },
      },
      { returnDocument: "after" },
    ).lean();
    if (!after) {
      const exists = await DisputeCase.exists({ _id: id });
      return exists
        ? NextResponse.json({ error: "This case is resolved and can’t be moved", code: "CASE_RESOLVED" }, { status: 409 })
        : NextResponse.json({ error: "Case not found" }, { status: 404 });
    }

    await recordAudit(auth, {
      area: "money",
      action: "dispute.status",
      target: { type: "dispute", id, label: after.case_number },
      summary: status === "waiting" ? `Marked ${after.case_number} as waiting on the ${waitingOn}` : `Moved ${after.case_number} back to open`,
      details: { status, waiting_on: status === "waiting" ? waitingOn : null },
    });
    return NextResponse.json({ data: await adminCaseDetail(after, auth.role), message: "Case updated" });
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || "Internal Server Error" }, { status: 500 });
  }
}
