import { NextRequest } from "next/server";
import { connectToDb } from "@/lib/db";
import Event from "@/server/models/Event.model";
import { mobileOk, mobileError } from "@/server/lib/mobileResponse";
import { requireMember } from "@/server/lib/mobileBusinessAuth";
import { eventStats, guestList, isObjectId, whenText } from "@/server/lib/eventOrganiser";
import { EventTicketPurchase } from "@/server/models/EventTicketPurchase.model";
import { EventRedemption } from "@/server/models/EventCodeRemtion.model";

type Props = { params: Promise<{ id: string; eventId: string }> };

/** The guest list: every order and registration, with check-in and refund state. Any member. */
export async function GET(req: NextRequest, { params }: Props) {
  try {
    await connectToDb();
    const { id, eventId } = await params;
    const access = await requireMember(req, id);
    if (!access.ok) return access.response;
    const e: any = isObjectId(eventId) ? await Event.findOne({ _id: eventId, user: access.business._id }).lean() : null;
    if (!e) return mobileError("Event not found", 404, null, "EVENT_NOT_FOUND");
    const [guests, purchases, regs] = await Promise.all([
      guestList(e),
      EventTicketPurchase.find({ event: e._id }).select("event status ticketTotal items verifiedKeys").lean<any[]>(),
      EventRedemption.find({ event: e._id }).select("event status").lean<any[]>(),
    ]);
    return mobileOk({
      event: { id: String(e._id), title: e.title, when: whenText(e).text, sales_paused: !!e.sales_paused, cancelled: !!e.cancelled_at, ...eventStats(e, purchases, regs) },
      guests,
    });
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}
