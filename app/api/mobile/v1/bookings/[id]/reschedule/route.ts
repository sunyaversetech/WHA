import { NextRequest } from "next/server";
import mongoose from "mongoose";
import { connectToDb } from "@/lib/db";
import Booking from "@/server/models/Booking.model";
import { BookingLock } from "@/server/models/BookingLock.model";
import { mobileOk, mobileError } from "@/server/lib/mobileResponse";
import { requireSignedIn } from "@/server/lib/mobileBusinessAuth";
import { CHANGEABLE_STATUSES, bookingPass, bookingTerms, checkChange, loadOwnBooking } from "@/server/lib/bookingTerms";
import { bookingPolicyFor, slotRefusal, HOLD_GRACE_MINUTES, REFUSAL_MESSAGES } from "@/server/lib/bookingRules";
import { notifyBookingChange } from "@/lib/booking-notifications";

type Props = { params: Promise<{ id: string }> };

/**
 * Move one of the person's bookings to a new time: { lock_id }. Hold the new
 * time first with POST /api/bookings/lock (same service); the hold is used up.
 * Follows the business's terms: 409 TOO_LATE_TO_CHANGE, ALREADY_STARTED or
 * NOT_CHANGEABLE; 410 LOCK_EXPIRED when the hold has run out.
 */
export async function POST(req: NextRequest, { params }: Props) {
  try {
    await connectToDb();
    const signedIn = await requireSignedIn(req);
    if (!signedIn.ok) return signedIn.response;
    const { id } = await params;
    const body = await req.json().catch(() => null);
    const lockId = body?.lock_id;
    if (typeof lockId !== "string" || !mongoose.isValidObjectId(lockId)) {
      return mobileError("lock_id is required", 400, { field: "lock_id" }, "VALIDATION_ERROR");
    }

    const own = await loadOwnBooking(signedIn.person.id, id);
    if (!own) return mobileError("Booking not found", 404, null, "BOOKING_NOT_FOUND");
    const check = checkChange(own.booking, bookingTerms(own.business, own.service), "move");
    if (!check.ok) return mobileError(check.message, 409, null, check.code);

    const lock: any = await BookingLock.findOne({
      _id: lockId,
      user_id: signedIn.person.id,
      service_id: own.booking.service_id,
      expires_at: { $gt: new Date() },
    }).lean();
    if (!lock) return mobileError("That time is no longer held. Pick it again.", 410, { field: "lock_id" }, "LOCK_EXPIRED");

    const gate = await bookingPolicyFor(String(own.booking.business_id));
    if (!gate.ok) return mobileError(gate.message, 409, null, gate.code);
    const refusal = slotRefusal(gate.policy, new Date(lock.start_time), new Date(), HOLD_GRACE_MINUTES);
    if (refusal) return mobileError(REFUSAL_MESSAGES[refusal], 409, null, refusal);

    const start = new Date(lock.start_time);
    const end =
      own.service?.duration_type === "not_fixed"
        ? new Date(lock.end_time)
        : new Date(start.getTime() + (Number(own.booking.duration) || 0) * 60_000);

    const session = await mongoose.startSession();
    let updated: any = null;
    try {
      await session.withTransaction(async () => {
        updated = await Booking.findOneAndUpdate(
          { _id: own.booking._id, user_id: own.booking.user_id, status: { $in: CHANGEABLE_STATUSES } },
          {
            $set: {
              start_time: start,
              end_time: end,
              duration: Math.round((end.getTime() - start.getTime()) / 60_000),
              employee_id: lock.employee_id ?? own.booking.employee_id ?? null,
              // A request stays a request; a confirmed booking is marked moved.
              status: own.booking.status === "pending" ? "pending" : "rescheduled",
              is_reminder_sent: false,
            },
            $unset: { proposal: "" },
          },
          { returnDocument: "after", session },
        ).lean();
        if (!updated) return;
        await BookingLock.deleteOne({ _id: lock._id }, { session });
      });
    } finally {
      await session.endSession();
    }
    if (!updated) return mobileError("This booking has just changed. Refresh and try again.", 409, null, "NOT_CHANGEABLE");

    // Emails both sides and tells the business (inbox and push). Never throws.
    await notifyBookingChange(String(own.booking._id), "rescheduled", "user");
    return mobileOk({ booking: bookingPass(updated, own.lookups) });
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}
