import { NextResponse } from "next/server";
import Booking from "@/server/models/Booking.model";
import { connectToDb } from "@/lib/db";
import { notifyBookingChange } from "@/lib/booking-notifications";
import { notifyCustomerOfChange } from "@/server/lib/bookingNotices";
import { captureBeforeStatus, settleAfterStatus } from "@/server/lib/bookingMoney";
import { requireBusinessUser } from "@/server/lib/businessAuth";

const ALLOWED_TRANSITIONS: Record<string, string[]> = {
  pending: ["confirmed", "rescheduled", "cancelled"],
  confirmed: ["arrived", "completed", "rescheduled", "no_show", "cancelled"],
  rescheduled: ["confirmed", "arrived", "cancelled"],
  arrived: ["completed", "no_show", "cancelled"],
  completed: ["refunded"],
  cancelled: [],
  no_show: [],
  refunded: [],
};

export async function PATCH(request: Request) {
  try {
    const auth = await requireBusinessUser(request);
    if (!auth.user) return auth.response;
    const business_id = auth.user.id;

    const { bookingId, newStatus, notes } = await request.json();

    if (!bookingId || !newStatus) {
      return NextResponse.json(
        { error: "Missing required fields: bookingId and newStatus" },
        { status: 400 },
      );
    }

    await connectToDb();

    const booking = await Booking.findOne({ _id: bookingId, business_id });
    if (!booking) {
      return NextResponse.json({ error: "Booking not found" }, { status: 404 });
    }

    const currentStatus = booking.status;

    if (currentStatus === newStatus) {
      return NextResponse.json({ success: true, data: booking });
    }

    const allowedNextStates = ALLOWED_TRANSITIONS[currentStatus] || [];
    if (!allowedNextStates.includes(newStatus)) {
      return NextResponse.json(
        {
          error: `Invalid status transition from '${currentStatus}' to '${newStatus}'.`,
        },
        { status: 400 },
      );
    }

    // A request's card hold (paid in the app) is charged when it goes ahead.
    const charged = await captureBeforeStatus(booking, newStatus);
    if (!charged.ok) {
      return NextResponse.json({ error: charged.message }, { status: charged.status });
    }
    const paidInApp = !!booking.payment && ["paid", "authorized"].includes(booking.payment_status);
    if (charged.ok && booking.payment_status === "authorized" && newStatus !== "cancelled") {
      booking.payment_status = "paid";
    }

    booking.status = newStatus;

    if (notes) {
      booking.notes = booking.notes ? `${booking.notes}\n${notes}` : notes;
    }

    if (newStatus === "refunded" && !paidInApp) {
      booking.payment_status = "refunded";
    }

    await booking.save();

    // Money paid in the app: refunds for cancellations, no-shows and refunds (never throws).
    await settleAfterStatus(booking._id, newStatus, "business");

    if (newStatus === "cancelled" || newStatus === "rescheduled") {
      await notifyBookingChange(booking._id.toString(), newStatus, "business");
    } else if (currentStatus === "pending" && newStatus === "confirmed") {
      // A request accepted: the customer hears in the app.
      await notifyCustomerOfChange(booking._id.toString(), "accepted");
    }

    return NextResponse.json({
      success: true,
      message: `Booking status updated to ${newStatus}`,
      data: booking,
    });
  } catch (error: any) {
    console.error("Error updating booking status:", error);
    return NextResponse.json(
      { error: "Internal Server Error", details: error.message },
      { status: 500 },
    );
  }
}
