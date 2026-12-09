import { NextRequest } from "next/server";
import { connectToDb } from "@/lib/db";
import Booking from "@/server/models/Booking.model";
import { mobileOk, mobileError } from "@/server/lib/mobileResponse";
import { requireSignedIn } from "@/server/lib/mobileBusinessAuth";
import { CHANGEABLE_STATUSES, bookingPass, bookingTerms, checkChange, loadOwnBooking } from "@/server/lib/bookingTerms";
import { notifyBookingChange } from "@/lib/booking-notifications";
import { settleCancelled } from "@/server/lib/bookingMoney";

type Props = { params: Promise<{ id: string }> };

/**
 * Cancel one of the person's bookings: { reason? }. Follows the business's
 * terms: 409 ALREADY_STARTED, CANCEL_NOT_ALLOWED or NOT_CHANGEABLE. A late
 * cancellation records its fee; nothing is charged unless it was paid in the app.
 */
export async function POST(req: NextRequest, { params }: Props) {
  try {
    await connectToDb();
    const signedIn = await requireSignedIn(req);
    if (!signedIn.ok) return signedIn.response;
    const { id } = await params;
    const body = await req.json().catch(() => ({}));
    const reason = typeof body?.reason === "string" ? body.reason.trim().slice(0, 300) : "";

    const own = await loadOwnBooking(signedIn.person.id, id);
    if (!own) return mobileError("Booking not found", 404, null, "BOOKING_NOT_FOUND");
    const check = checkChange(own.booking, bookingTerms(own.business, own.service), "cancel");
    if (!check.ok) return mobileError(check.message, 409, null, check.code);

    const paid = own.booking.payment_status === "paid";
    const feeAmount = paid ? Math.round(own.booking.total_price * check.fee_percent) / 100 : 0;
    const updated = await Booking.findOneAndUpdate(
      { _id: own.booking._id, user_id: own.booking.user_id, status: { $in: CHANGEABLE_STATUSES } },
      {
        $set: {
          status: "cancelled",
          cancellation: { by: "customer", at: new Date(), reason: reason || null, late: check.late, fee_percent: check.fee_percent, fee_amount: feeAmount },
        },
        $unset: { proposal: "" },
      },
      { returnDocument: "after" },
    ).lean();
    if (!updated) return mobileError("This booking has just changed. Refresh and try again.", 409, null, "NOT_CHANGEABLE");

    // Refund what the terms give back (card and points). Never throws.
    const settled = await settleCancelled(own.booking._id, check.fee_percent);
    // Emails both sides and tells the business (inbox and push). Never throws.
    await notifyBookingChange(String(own.booking._id), "cancelled", "user");
    const after = (await Booking.findById(own.booking._id).lean()) ?? updated;
    return mobileOk({
      booking: bookingPass(after, own.lookups),
      fee: { percent: check.fee_percent, amount: feeAmount, charged: paid && check.fee_percent > 0 },
      refund: { amount: settled.refunded, points: settled.points_returned },
    });
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}
