import { NextRequest } from "next/server";
import { connectToDb } from "@/lib/db";
import User from "@/server/models/Auth.model";
import Booking from "@/server/models/Booking.model";
import Event from "@/server/models/Event.model";
import { mobileOk, mobileError } from "@/server/lib/mobileResponse";
import { requireMember } from "@/server/lib/mobileBusinessAuth";
import { writeBusiness } from "@/server/lib/businessAccess";
import { settleCancelled } from "@/server/lib/bookingMoney";
import { cancelEvent } from "@/server/lib/eventOrganiser";
import { notifyBookingChange } from "@/lib/booking-notifications";

type Props = { params: Promise<{ id: string }> };

const ACTIVE_BOOKING = ["pending", "confirmed", "rescheduled", "arrived"];

/**
 * Close a business (owner only). Its page comes off WHA and nobody can book;
 * its records are kept. Body: { confirm: true, cancel_bookings?, cancel_events? }.
 *
 * Upcoming bookings (cancel_bookings) and upcoming events with tickets or
 * registrations (cancel_events) are cancelled and refunded in full, and
 * customers told; without the flag, closing is refused with HAS_UPCOMING so
 * the app can ask first.
 */
export async function POST(req: NextRequest, { params }: Props) {
  try {
    await connectToDb();
    const { id } = await params;
    const access = await requireMember(req, id, { roles: ["owner"], allowBlocked: true });
    if (!access.ok) return access.response;
    const body = await req.json().catch(() => null);
    if (body?.confirm !== true) {
      return mobileError("Send { confirm: true } to close this business", 400, null, "CONFIRM_REQUIRED");
    }

    const now = new Date();
    const today = now.toISOString().slice(0, 10);
    const [bookings, events] = await Promise.all([
      Booking.countDocuments({ business_id: id, start_time: { $gt: now }, status: { $in: ACTIVE_BOOKING } }),
      Event.countDocuments({
        user: id,
        cancelled_at: null,
        "dateRange.to": { $gte: today },
        $or: [{ sold_quantity: { $gt: 0 } }, { registration_sold: { $gt: 0 } }, { "options.sold": { $gt: 0 } }],
      }),
    ]);
    if ((events && body?.cancel_events !== true) || (bookings && body?.cancel_bookings !== true)) {
      return mobileError(
        events && body?.cancel_events !== true
          ? "This business has upcoming events with tickets sold. Close with cancel_events: true to cancel them and refund everyone."
          : "This business has upcoming bookings. Close with cancel_bookings: true to cancel and refund them.",
        409,
        { upcoming_bookings: bookings, upcoming_events_with_tickets: events },
        "HAS_UPCOMING",
      );
    }

    // Cancel upcoming events with tickets, refunding everyone; guests are told.
    let eventsCancelled = 0;
    const refundFailed: string[] = [];
    if (events) {
      const upcomingEvents = await Event.find({
        user: id,
        cancelled_at: null,
        "dateRange.to": { $gte: today },
        $or: [{ sold_quantity: { $gt: 0 } }, { registration_sold: { $gt: 0 } }, { "options.sold": { $gt: 0 } }],
      }).lean<any[]>();
      for (const e of upcomingEvents) {
        const r = await cancelEvent(e, "The business has closed");
        eventsCancelled++;
        refundFailed.push(...r.refund_failed);
      }
    }

    // Cancel and refund upcoming bookings; customers are told (never throws).
    let cancelled = 0;
    if (bookings) {
      const reason = "The business has closed";
      const upcoming = await Booking.find({ business_id: id, start_time: { $gt: now }, status: { $in: ACTIVE_BOOKING } }).select("_id").lean<any[]>();
      for (const b of upcoming) {
        const done = await Booking.updateOne(
          { _id: b._id, status: { $in: ACTIVE_BOOKING } },
          { $set: { status: "cancelled", cancellation: { by: "business", at: now, reason, late: false, fee_percent: 0, fee_amount: 0 } }, $unset: { proposal: "" } },
        );
        if (!done.modifiedCount) continue;
        cancelled++;
        await settleCancelled(b._id, 0);
        await notifyBookingChange(String(b._id), "cancelled", "business", reason);
      }
    }

    await writeBusiness(id, {
      status: "closed",
      closed_at: now,
      verified: false,
      "pause.kind": null,
      "pause.from": null,
      "pause.to": null,
    });
    // Nobody keeps acting for it by default.
    await User.updateMany({ active_business_id: id }, { $set: { active_business_id: null } });
    return mobileOk({ closed: true, bookings_cancelled: cancelled, events_cancelled: eventsCancelled, refund_failed: refundFailed });
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}
