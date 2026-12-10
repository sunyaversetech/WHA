import { NextRequest } from "next/server";
import { connectToDb } from "@/lib/db";
import Event from "@/server/models/Event.model";
import { EventTicketPurchase } from "@/server/models/EventTicketPurchase.model";
import { EventRedemption } from "@/server/models/EventCodeRemtion.model";
import { mobileOk, mobileError } from "@/server/lib/mobileResponse";
import { OWNER_ADMIN, requireMember } from "@/server/lib/mobileBusinessAuth";
import { cancelEvent, cancelRegistration, isObjectId, messageGuests, moveEvent, planMove, refundOrder, whenText } from "@/server/lib/eventOrganiser";
import { notifyUser } from "@/server/lib/notify";
import { stripeConfigured } from "@/server/lib/stripeClient";
import type { MemberRole } from "@/server/models/BusinessMember.model";

// What an organiser does with an event. POST /:action with
//   message  { text }                         all guests (any member; 20 per event)
//   pause / resume                            new ticket sales (owner, admin)
//   move     { date, start_time?, end_time? } a new date; guests told (owner, admin)
//   cancel   { reason? }                      refund everyone, take it off WHA (owner, admin)
//   refund   { guest_id }                     one order or registration, in full (owner, admin)

type Props = { params: Promise<{ id: string; eventId: string; action: string }> };

const ACTIONS: Record<string, readonly MemberRole[] | null> = {
  message: null,
  pause: OWNER_ADMIN,
  resume: OWNER_ADMIN,
  move: OWNER_ADMIN,
  cancel: OWNER_ADMIN,
  refund: OWNER_ADMIN,
};
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const bad = (field: string, message: string) => mobileError(message, 400, { field }, "VALIDATION_ERROR");

export async function POST(req: NextRequest, { params }: Props) {
  try {
    await connectToDb();
    const { id, eventId, action } = await params;
    if (!(action in ACTIONS)) return mobileError("Unknown action", 404, null, "NOT_FOUND");
    const access = await requireMember(req, id, ACTIONS[action] ? { roles: ACTIONS[action]! } : {});
    if (!access.ok) return access.response;
    const e: any = isObjectId(eventId) ? await Event.findOne({ _id: eventId, user: access.business._id }).lean() : null;
    if (!e) return mobileError("Event not found", 404, null, "EVENT_NOT_FOUND");
    if (e.cancelled_at) return mobileError("This event has been cancelled", 409, null, "EVENT_CANCELLED");
    const body = await req.json().catch(() => ({}));
    const w = whenText(e);
    const over = !!w.end && w.end <= new Date();

    switch (action) {
      case "message": {
        const text = typeof body?.text === "string" ? body.text.trim() : "";
        if (!text || text.length > 300) return bad("text", "text is required (up to 300 characters)");
        const r = await messageGuests(e, text);
        if (!r.ok) return mobileError(r.message, r.status, null, r.code);
        return mobileOk({ sent: r.sent });
      }
      case "pause":
      case "resume": {
        await Event.updateOne({ _id: e._id }, { $set: { sales_paused: action === "pause" } });
        return mobileOk({ sales_paused: action === "pause" });
      }
      case "move": {
        if (over) return mobileError("This event is over", 409, null, "EVENT_OVER");
        if (typeof body?.date !== "string" || !DATE.test(body.date) || Number.isNaN(Date.parse(body.date))) return bad("date", "date must be YYYY-MM-DD");
        for (const f of ["start_time", "end_time"]) {
          if (body[f] != null && (typeof body[f] !== "string" || !HHMM.test(body[f]))) return bad(f, `${f} must be HH:mm`);
        }
        const to = { date: body.date, start_time: body.start_time ?? undefined, end_time: body.end_time ?? undefined };
        const next = whenText(planMove(e, to).preview);
        if (!next.start || next.start <= new Date()) return bad("date", "The new date must be in the future");
        const moved = await moveEvent(e, to);
        const nw = whenText(moved.event);
        return mobileOk({ when: nw.text, date: nw.date, told: moved.told });
      }
      case "cancel": {
        if (over) return mobileError("This event is over", 409, null, "EVENT_OVER");
        if (!stripeConfigured()) {
          const paid = await EventTicketPurchase.exists({ event: e._id, status: { $ne: "refunded" }, totalAmount: { $gt: 0 } });
          if (paid) return mobileError("Payments are not set up, so refunds can't be made", 503, null, "PAYMENTS_UNAVAILABLE");
        }
        const reason = typeof body?.reason === "string" ? body.reason.trim().slice(0, 200) || null : null;
        return mobileOk(await cancelEvent(e, reason));
      }
      case "refund": {
        if (over) return mobileError("This event is over", 409, null, "EVENT_OVER");
        const gid = body?.guest_id;
        if (!isObjectId(gid)) return bad("guest_id", "guest_id is required");
        const order: any = await EventTicketPurchase.findOne({ _id: gid, event: e._id }).lean();
        if (order) {
          if (order.status === "refunded") return mobileError("This order is already refunded", 409, null, "ALREADY_REFUNDED");
          if ((order.verifiedKeys?.length ?? 0) > 0) return mobileError("Guests on this order have checked in", 409, null, "CHECKED_IN");
          const r = await refundOrder(order._id, "organiser_refund");
          if (!r.ok) return mobileError(`The refund didn't go through: ${r.error}`, 502, null, "REFUND_FAILED");
          await notifyUser(String(order.user), {
            kind: "event_changed",
            title: "Tickets refunded",
            body: `${e.title}: the organiser refunded your order${r.amount ? ` (A$${r.amount.toFixed(2)})` : ""}. It can take 5–10 days to reach your card.`,
            href: `/event/${e._id}`,
            related_id: String(e._id),
          });
          return mobileOk({ refunded: true, amount: r.amount });
        }
        const reg: any = await EventRedemption.findOne({ _id: gid, event: e._id }).lean();
        if (!reg) return mobileError("Guest not found", 404, { field: "guest_id" }, "GUEST_NOT_FOUND");
        if (reg.status !== "pending") return mobileError(reg.status === "cancelled" ? "Already cancelled" : "This guest has checked in", 409, null, reg.status === "cancelled" ? "ALREADY_REFUNDED" : "CHECKED_IN");
        await cancelRegistration(reg._id);
        await notifyUser(String(reg.user), {
          kind: "event_changed",
          title: "Registration cancelled",
          body: `${e.title}: the organiser cancelled your registration.`,
          href: `/event/${e._id}`,
          related_id: String(e._id),
        });
        return mobileOk({ refunded: true, amount: 0 });
      }
    }
    return mobileError("Unknown action", 404, null, "NOT_FOUND");
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}
