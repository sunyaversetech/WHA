import { NextRequest } from "next/server";
import mongoose from "mongoose";
import { connectToDb } from "@/lib/db";
import Booking from "@/server/models/Booking.model";
import { mobileOk, mobileError } from "@/server/lib/mobileResponse";
import { requireMember } from "@/server/lib/mobileBusinessAuth";
import { bizBookingItem, bizLookups, businessTz, findBusinessBooking } from "@/server/lib/bizBookings";

type Props = { params: Promise<{ id: string; bookingId: string }> };

/** One booking, with the customer's history at this business (visits, no-shows, last five). */
export async function GET(req: NextRequest, { params }: Props) {
  try {
    await connectToDb();
    const { id, bookingId } = await params;
    const access = await requireMember(req, id);
    if (!access.ok) return access.response;
    const b = await findBusinessBooking(String(access.business._id), bookingId);
    if (!b) return mobileError("Booking not found", 404, null, "BOOKING_NOT_FOUND");
    const tz = businessTz(access.business);

    const past = b.client
      ? []
      : await Booking.find({ business_id: String(access.business._id), user_id: new mongoose.Types.ObjectId(String(b.user_id)), _id: { $ne: b._id } })
          .sort({ start_time: -1 })
          .limit(200)
          .lean<any[]>();
    const l = await bizLookups([b, ...past.slice(0, 5)]);
    const item = bizBookingItem(b, l, tz);
    return mobileOk({
      booking: item,
      client: {
        visits: past.filter((p) => p.status === "completed" || p.status === "arrived").length,
        no_shows: past.filter((p) => p.status === "no_show").length,
        history: past.slice(0, 5).map((p) => {
          const v = bizBookingItem(p, l, tz);
          return { id: v.id, date: v.date, service_name: v.service.name, status: v.status, price: v.price };
        }),
      },
    });
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}
