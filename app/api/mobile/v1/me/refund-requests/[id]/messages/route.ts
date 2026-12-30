import { NextRequest } from "next/server";
import { connectToDb } from "@/lib/db";
import DisputeCase from "@/server/models/DisputeCase.model";
import { mobileOk, mobileError } from "@/server/lib/mobileResponse";
import { requireSignedIn } from "@/server/lib/mobileBusinessAuth";
import { MESSAGE_MAX, customerCaseView, isOid } from "@/server/lib/disputes";
import { notifyAdmins } from "@/server/lib/adminNotify";

// POST { text }: the customer adds a message to their own refund request while
// it is not resolved. A request that was waiting on them goes back to open.

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    await connectToDb();
    const signedIn = await requireSignedIn(req);
    if (!signedIn.ok) return signedIn.response;

    const { id } = await params;
    if (!isOid(id)) return mobileError("Refund request not found", 404, null, "NOT_FOUND");
    const body = await req.json().catch(() => null);
    const text = typeof body?.text === "string" ? body.text.trim() : "";
    if (text.length < 1 || text.length > MESSAGE_MAX) {
      return mobileError(`Write a message of up to ${MESSAGE_MAX.toLocaleString("en-AU")} characters`, 400, { field: "text" }, "VALIDATION_ERROR");
    }

    const mine = { _id: id, customer_id: signedIn.person.id, kind: "refund_request" };
    const current: any = await DisputeCase.findOne(mine).select("status waiting_on").lean();
    if (!current) return mobileError("Refund request not found", 404, null, "NOT_FOUND");
    if (current.status === "resolved") return mobileError("This refund request is closed", 409, null, "CASE_CLOSED");

    const who = signedIn.person.name || signedIn.person.email || "Customer";
    const wasWaitingOnThem = current.status === "waiting" && current.waiting_on === "customer";
    const after: any = await DisputeCase.findOneAndUpdate(
      { ...mine, status: { $ne: "resolved" } },
      {
        $push: { messages: { from: "customer", author_id: signedIn.person.id, author_name: who, text, at: new Date() } },
        ...(wasWaitingOnThem ? { $set: { status: "open", waiting_on: null } } : {}),
      },
      { returnDocument: "after" },
    ).lean();
    if (!after) return mobileError("This refund request is closed", 409, null, "CASE_CLOSED");

    await notifyAdmins({
      kind: "refund_request_message",
      title: "Customer replied on a refund request",
      body: `${after.case_number}: ${who} wrote “${text.slice(0, 200)}”`,
      business_id: after.business_id ?? null,
      href: `/super-admin/disputes?case=${after._id}`,
    });
    return mobileOk({ request: customerCaseView(after) }, null, 201);
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}
