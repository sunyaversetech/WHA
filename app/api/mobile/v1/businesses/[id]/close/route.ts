import { NextRequest } from "next/server";
import { connectToDb } from "@/lib/db";
import User from "@/server/models/Auth.model";
import Booking from "@/server/models/Booking.model";
import Event from "@/server/models/Event.model";
import { mobileOk, mobileError } from "@/server/lib/mobileResponse";
import { requireMember } from "@/server/lib/mobileBusinessAuth";
import { writeBusiness } from "@/server/lib/businessAccess";

type Props = { params: Promise<{ id: string }> };

const ACTIVE_BOOKING = ["pending", "confirmed", "rescheduled", "arrived"];

/**
 * Close a business (owner only). Its page comes off WHA and nobody can book;
 * its records are kept. Body: { confirm: true }.
 *
 * Refused with HAS_UPCOMING while it has upcoming bookings or upcoming events
 * with tickets sold: cancelling and refunding those automatically is not built
 * yet, so the owner deals with them first (or pauses bookings instead).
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
        "dateRange.to": { $gte: today },
        $or: [{ sold_quantity: { $gt: 0 } }, { registration_sold: { $gt: 0 } }, { "options.sold": { $gt: 0 } }],
      }),
    ]);
    if (bookings || events) {
      return mobileError(
        "Cancel or finish upcoming bookings and events before closing",
        409,
        { upcoming_bookings: bookings, upcoming_events_with_tickets: events },
        "HAS_UPCOMING",
      );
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
    return mobileOk({ closed: true });
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}
