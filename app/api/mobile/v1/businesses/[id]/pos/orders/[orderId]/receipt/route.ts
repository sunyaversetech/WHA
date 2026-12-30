import { NextRequest } from "next/server";
import { connectToDb } from "@/lib/db";
import { mobileError, mobileOk } from "@/server/lib/mobileResponse";
import { sendSimpleMail } from "@/lib/mail";
import { requireMember } from "@/server/lib/mobileBusinessAuth";
import { businessTz } from "@/server/lib/bizBookings";
import { findOrder, orderView } from "@/server/lib/pos";
import { receiptEmail } from "@/server/lib/posReceipt";
import PosOrder from "@/server/models/PosOrder.model";

type Props = { params: Promise<{ id: string; orderId: string }> };

const MAX_SENDS = 5;

/** Email the receipt: { email }. Any member; up to 5 per sale. The address is not kept. */
export async function POST(req: NextRequest, { params }: Props) {
  try {
    await connectToDb();
    const { id, orderId } = await params;
    const access = await requireMember(req, id);
    if (!access.ok) return access.response;
    const body = await req.json().catch(() => null);
    const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
    if (email.length > 120 || !/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email)) return mobileError("Enter a valid email address", 400, { field: "email" }, "VALIDATION_ERROR");
    const order = await findOrder(String(access.business._id), orderId);
    if (!order) return mobileError("Sale not found", 404, null, "ORDER_NOT_FOUND");
    const counted = await PosOrder.updateOne({ _id: order._id, receipts_sent: { $lt: MAX_SENDS } }, { $inc: { receipts_sent: 1 } });
    if (!counted.modifiedCount) return mobileError(`A receipt can be emailed up to ${MAX_SENDS} times`, 429, null, "TOO_MANY_RECEIPTS");
    const mail = receiptEmail(orderView(order, businessTz(access.business)));
    const sent = await sendSimpleMail(email, mail.subject, mail.text, mail.html);
    if (!sent.success) return mobileError("We couldn't send the receipt. Try again.", 502, null, "EMAIL_FAILED");
    return mobileOk({ sent: true });
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}
