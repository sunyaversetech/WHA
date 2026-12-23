import { NextRequest } from "next/server";
import mongoose from "mongoose";
import { connectToDb } from "@/lib/db";
import Booking from "@/server/models/Booking.model";
import { Service } from "@/server/models/Service.model";
import { mobileOk, mobileError } from "@/server/lib/mobileResponse";
import { OWNER_ADMIN, requireMember } from "@/server/lib/mobileBusinessAuth";
import { bizBookingItem, bizLookups, businessTz, findBusinessBooking } from "@/server/lib/bizBookings";
import { bookingTerms } from "@/server/lib/bookingTerms";
import { timeIsFree } from "@/server/lib/slotConflicts";
import { notifyCustomerOfChange } from "@/server/lib/bookingNotices";
import { notifyUser } from "@/server/lib/notify";
import { notifyBookingChange } from "@/lib/booking-notifications";
import { captureBooking, settleCancelled } from "@/server/lib/bookingMoney";
import type { MemberRole } from "@/server/models/BusinessMember.model";

// What a business does with one of its bookings. POST /:action with
//   accept                      a request (owner, admin)
//   decline   { reason? }       a request (owner, admin)
//   cancel    { reason? }       (owner, admin); the customer is told
//   move      { start_time, employee_id?, note? }  (owner, admin): offers the
//             customer a new time to accept; a walk-in moves straight away
//   check-in                    from 3 hours before the start (any member)
//   no-show                     after the start (any member)
//   complete                    after the start (any member)
//   message   { text }          to the customer (any member; 20 per booking)

type Props = { params: Promise<{ id: string; bookingId: string; action: string }> };

const ACTIONS: Record<string, readonly MemberRole[] | null> = {
  accept: OWNER_ADMIN,
  decline: OWNER_ADMIN,
  cancel: OWNER_ADMIN,
  move: OWNER_ADMIN,
  "check-in": null,
  "no-show": null,
  complete: null,
  message: null,
};

const H = 3_600_000;
const MAX_MESSAGES = 20;
const conflict = (message: string, code: string) => mobileError(message, 409, null, code);
const bad = (field: string, message: string) => mobileError(message, 400, { field }, "VALIDATION_ERROR");
const reasonOf = (body: any) => (typeof body?.reason === "string" ? body.reason.trim().slice(0, 300) : "") || null;

export async function POST(req: NextRequest, { params }: Props) {
  try {
    await connectToDb();
    const { id, bookingId, action } = await params;
    if (!(action in ACTIONS)) return mobileError("Unknown action", 404, null, "NOT_FOUND");
    const access = await requireMember(req, id, ACTIONS[action] ? { roles: ACTIONS[action]! } : {});
    if (!access.ok) return access.response;
    const business = access.business;
    const businessId = String(business._id);
    const b = await findBusinessBooking(businessId, bookingId);
    if (!b) return mobileError("Booking not found", 404, null, "BOOKING_NOT_FOUND");
    const body = await req.json().catch(() => ({}));
    const now = new Date();
    const start = new Date(b.start_time);
    const hasAccount = !b.client;

    // Change the booking only if it's still in one of `from`; null when it moved on meanwhile.
    const update = (from: string[], set: Record<string, unknown>, unset?: Record<string, "">) =>
      Booking.findOneAndUpdate(
        { _id: b._id, status: { $in: from } },
        { $set: set, ...(unset ? { $unset: unset } : {}) },
        { returnDocument: "after" },
      ).lean<any>();
    const changed = "This booking has just changed. Refresh and try again.";

    let after: any = null;
    let extra: Record<string, unknown> = {};

    switch (action) {
      case "accept": {
        if (b.status !== "pending") return conflict("Only a request can be accepted", "NOT_A_REQUEST");
        if (start <= now) return conflict("This request's time has passed", "ALREADY_STARTED");
        // A card hold is charged now.
        const charged = await captureBooking(b._id);
        if (!charged.ok) return mobileError(charged.message, charged.status, null, charged.code);
        after = await update(["pending"], { status: "confirmed" }, { proposal: "" });
        if (!after) return conflict(changed, "NOT_CHANGEABLE");
        await notifyCustomerOfChange(String(b._id), "accepted");
        break;
      }
      case "decline": {
        if (b.status !== "pending") return conflict("Only a request can be declined", "NOT_A_REQUEST");
        const reason = reasonOf(body);
        after = await update(["pending"], { status: "cancelled", cancellation: { by: "business", at: now, reason, late: false, fee_percent: 0, fee_amount: 0 } }, { proposal: "" });
        if (!after) return conflict(changed, "NOT_CHANGEABLE");
        await settleCancelled(b._id, 0);
        await notifyCustomerOfChange(String(b._id), "declined", reason);
        break;
      }
      case "cancel": {
        const reason = reasonOf(body);
        after = await update(
          ["pending", "confirmed", "rescheduled", "arrived"],
          { status: "cancelled", cancellation: { by: "business", at: now, reason, late: false, fee_percent: 0, fee_amount: 0 } },
          { proposal: "" },
        );
        if (!after) return conflict("This booking can't be cancelled now", "NOT_CHANGEABLE");
        // A full refund when the business cancels (never throws).
        extra = { refund: await settleCancelled(b._id, 0) };
        // Emails both sides and tells the customer in the app. Never throws.
        await notifyBookingChange(String(b._id), "cancelled", "business", reason);
        break;
      }
      case "move": {
        if (!["pending", "confirmed", "rescheduled"].includes(b.status)) return conflict("This booking can't be moved now", "NOT_CHANGEABLE");
        const to = new Date(typeof body?.start_time === "string" ? body.start_time : NaN);
        if (Number.isNaN(to.getTime())) return bad("start_time", "start_time is required");
        if (to <= now) return bad("start_time", "The new time must be in the future");
        if (body?.employee_id != null && (typeof body.employee_id !== "string" || !mongoose.isValidObjectId(body.employee_id))) {
          return bad("employee_id", "employee_id is not valid");
        }
        const note = typeof body?.note === "string" ? body.note.trim().slice(0, 300) || null : null;
        const service: any = await Service.findById(b.service_id).lean();
        if (!service) return conflict("This booking's service no longer exists", "SERVICE_NOT_FOUND");
        const minutes = Number(b.duration) || Math.round((new Date(b.end_time).getTime() - start.getTime()) / 60_000);
        const toEnd = new Date(to.getTime() + minutes * 60_000);
        const free = await timeIsFree({
          service,
          start: to,
          end: toEnd,
          employee_id: body?.employee_id ?? (b.employee_id ? String(b.employee_id) : null),
          exclude_booking_id: b._id,
          quantity: b.inventory_quantity || 1,
        });
        if (!free.ok) return conflict(free.message, free.code);
        if (hasAccount) {
          after = await update(["pending", "confirmed", "rescheduled"], {
            proposal: { start_time: to, end_time: toEnd, employee_id: free.employee_id, note, at: now },
          });
          if (!after) return conflict(changed, "NOT_CHANGEABLE");
          await notifyCustomerOfChange(String(b._id), "proposed", note);
          extra = { proposed: true };
        } else {
          after = await update(["pending", "confirmed", "rescheduled"], {
            start_time: to,
            end_time: toEnd,
            employee_id: free.employee_id,
            status: b.status === "pending" ? "pending" : "rescheduled",
          });
          if (!after) return conflict(changed, "NOT_CHANGEABLE");
          extra = { proposed: false };
        }
        break;
      }
      case "check-in": {
        if (!["confirmed", "rescheduled"].includes(b.status)) return conflict(`A ${b.status.replace("_", "-")} booking can't be checked in`, "NOT_CHANGEABLE");
        if (start.getTime() - now.getTime() > 3 * H) return conflict("Check-in opens 3 hours before the booking", "TOO_EARLY");
        after = await update(["confirmed", "rescheduled"], { status: "arrived" }, { proposal: "" });
        if (!after) return conflict(changed, "NOT_CHANGEABLE");
        break;
      }
      case "no-show": {
        if (!["confirmed", "rescheduled", "arrived"].includes(b.status)) return conflict(`A ${b.status.replace("_", "-")} booking can't be marked as a no-show`, "NOT_CHANGEABLE");
        if (start > now) return conflict("A booking can be marked as a no-show once it has started", "TOO_EARLY");
        const service: any = await Service.findById(b.service_id).select("cancellation_policy").lean();
        const terms = bookingTerms(business, service);
        const paid = b.payment_status === "paid";
        const fee = terms.no_show_fee_percent;
        after = await update(
          ["confirmed", "rescheduled", "arrived"],
          { status: "no_show", cancellation: { by: "business", at: now, reason: "No-show", late: true, fee_percent: fee, fee_amount: paid ? Math.round(b.total_price * fee) / 100 : 0 } },
          { proposal: "" },
        );
        if (!after) return conflict(changed, "NOT_CHANGEABLE");
        const settled = await settleCancelled(b._id, fee);
        if (hasAccount) await notifyCustomerOfChange(String(b._id), "no_show");
        extra = { fee: { percent: fee, amount: after.cancellation.fee_amount, charged: paid && fee > 0 }, refund: settled };
        break;
      }
      case "complete": {
        if (!["confirmed", "rescheduled", "arrived"].includes(b.status)) return conflict(`A ${b.status.replace("_", "-")} booking can't be completed`, "NOT_CHANGEABLE");
        if (start > now) return conflict("A booking can be completed once it has started", "TOO_EARLY");
        after = await update(["confirmed", "rescheduled", "arrived"], { status: "completed" }, { proposal: "" });
        if (!after) return conflict(changed, "NOT_CHANGEABLE");
        break;
      }
      case "message": {
        const text = typeof body?.text === "string" ? body.text.trim() : "";
        if (!text || text.length > 300) return bad("text", "text is required (up to 300 characters)");
        if (!hasAccount) return conflict("This client doesn't use WHA. Call or text them instead.", "NO_ACCOUNT");
        after = await Booking.findOneAndUpdate(
          { _id: b._id, $or: [{ messages_sent: { $exists: false } }, { messages_sent: { $lt: MAX_MESSAGES } }] },
          { $inc: { messages_sent: 1 } },
          { returnDocument: "after" },
        ).lean<any>();
        if (!after) return mobileError(`Up to ${MAX_MESSAGES} messages can be sent about one booking`, 429, null, "TOO_MANY_MESSAGES");
        await notifyUser(String(b.user_id), {
          kind: "business_message",
          title: business.business_name,
          body: text,
          href: `/booking/${b._id}`,
          related_id: String(b._id),
        });
        extra = { sent: true };
        break;
      }
    }

    const tz = businessTz(business);
    const fresh = (await Booking.findById(after._id).lean<any>()) ?? after;
    return mobileOk({ booking: bizBookingItem(fresh, await bizLookups([fresh]), tz), ...extra });
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}
