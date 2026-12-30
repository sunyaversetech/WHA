import { NextRequest } from "next/server";
import { connectToDb } from "@/lib/db";
import DisputeCase, { DISPUTE_SUBJECTS, type DisputeSubject } from "@/server/models/DisputeCase.model";
import { mobileOk, mobileError } from "@/server/lib/mobileResponse";
import { requireSignedIn } from "@/server/lib/mobileBusinessAuth";
import { REASON_MAX, REASON_MIN, createRefundRequest, customerCaseView, isOid } from "@/server/lib/disputes";

// A customer asks WHA to look at a refund for their own booking or ticket
// order, and reads their requests back. One open request per booking or order.

const bad = (field: string, message: string) => mobileError(message, 400, { field }, "VALIDATION_ERROR");

/** GET: the signed-in person's refund requests, newest first, with their messages. */
export async function GET(req: NextRequest) {
  try {
    await connectToDb();
    const signedIn = await requireSignedIn(req);
    if (!signedIn.ok) return signedIn.response;
    const cases = await DisputeCase.find({ customer_id: signedIn.person.id, kind: "refund_request" })
      .sort({ created_at: -1, _id: -1 })
      .limit(100)
      .lean<any[]>();
    return mobileOk({ requests: cases.map(customerCaseView) });
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}

/** POST { type: "booking" | "ticket", id, reason }: open a refund request. */
export async function POST(req: NextRequest) {
  try {
    await connectToDb();
    const signedIn = await requireSignedIn(req);
    if (!signedIn.ok) return signedIn.response;

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) return bad("body", "Send a JSON object");
    const { type, id, reason } = body as Record<string, unknown>;
    if (typeof type !== "string" || !DISPUTE_SUBJECTS.includes(type as DisputeSubject)) return bad("type", "type must be booking or ticket");
    if (!isOid(id)) return bad("id", "id is not valid");
    const why = typeof reason === "string" ? reason.trim() : "";
    if (why.length < REASON_MIN || why.length > REASON_MAX) {
      return bad("reason", `Tell us what happened in ${REASON_MIN} to ${REASON_MAX.toLocaleString("en-AU")} characters`);
    }

    const made = await createRefundRequest(signedIn.person, { type: type as DisputeSubject, id, reason: why });
    if (!made.ok) return mobileError(made.message, made.status, made.field ? { field: made.field } : null, made.code);
    return mobileOk({ request: customerCaseView(made.doc) }, null, 201);
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}
