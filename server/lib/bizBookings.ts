import mongoose from "mongoose";
import Booking from "@/server/models/Booking.model";
import User from "@/server/models/Auth.model";
import { Service } from "@/server/models/Service.model";
import { Employee } from "@/server/models/Employee.model";
import { addDays, auTimeZone, dayStart, fmtTime, localDate } from "./feedTime";
import { bookingRef } from "./bookingTerms";

// A business's bookings as its team sees them in the app.

const DEFAULT_TZ = "Australia/Sydney";
export const businessTz = (b: any) => auTimeZone(b?.latitude, b?.longitude) ?? DEFAULT_TZ;

/** The pill the app shows for each booking. */
export type BizTag = "request" | "moved" | "in" | "next" | "ok" | "done" | "cancel" | "bcancel" | "noshow";

const short = (u: any) => {
  const first = (u?.first_name || u?.name || "").trim().split(/\s+/)[0] || "";
  const last = (u?.last_name || (u?.name || "").trim().split(/\s+/).slice(1).join(" ") || "").trim();
  return first ? `${first}${last ? ` ${last[0].toUpperCase()}.` : ""}` : "Customer";
};

const durText = (m: number) => (m >= 60 ? `${Math.floor(m / 60)} hr${m % 60 ? ` ${m % 60} min` : ""}` : `${m} min`);

export async function bizLookups(bookings: any[]) {
  const ids = (xs: unknown[]) => [...new Set(xs.filter((x) => x && mongoose.isValidObjectId(x)).map(String))];
  const [users, services, employees] = await Promise.all([
    User.find({ _id: { $in: ids(bookings.map((b) => b.user_id)) } }).select("name first_name last_name phone_number email").lean<any[]>(),
    Service.find({ _id: { $in: ids(bookings.map((b) => b.service_id)) } }).select("name title").lean<any[]>(),
    Employee.find({ _id: { $in: ids(bookings.flatMap((b) => [b.employee_id, b.proposal?.employee_id])) } }).select("full_name").lean<any[]>(),
  ]);
  const map = (xs: any[]) => new Map(xs.map((x) => [String(x._id), x]));
  return { users: map(users), services: map(services), employees: map(employees) };
}
export type BizLookups = Awaited<ReturnType<typeof bizLookups>>;

function tagOf(b: any, nextId: string | null): BizTag {
  if (b.status === "pending" && b.is_request) return "request";
  if (b.proposal?.start_time && ["confirmed", "rescheduled", "pending"].includes(b.status)) return "moved";
  if (b.status === "arrived") return "in";
  if (b.status === "completed") return "done";
  if (b.status === "no_show") return "noshow";
  if (b.status === "cancelled" || b.status === "refunded") return b.cancellation?.by === "business" ? "bcancel" : "cancel";
  return String(b._id) === nextId ? "next" : "ok";
}

export function bizBookingItem(b: any, l: BizLookups, tz: string, nextId: string | null = null) {
  const u = l.users.get(String(b.user_id));
  const svc = l.services.get(String(b.service_id));
  const emp = l.employees.get(String(b.employee_id));
  const start = new Date(b.start_time);
  const end = new Date(b.end_time);
  const minutes = Number(b.duration) || Math.round((end.getTime() - start.getTime()) / 60_000);
  const walkIn = !u && !!b.client;
  const propEmp = b.proposal?.employee_id ? l.employees.get(String(b.proposal.employee_id)) : null;
  return {
    id: String(b._id),
    ref: bookingRef(b._id),
    date: localDate(start, tz),
    start_time: start.toISOString(),
    end_time: end.toISOString(),
    time_text: fmtTime(start, tz),
    len_text: durText(minutes),
    customer: walkIn
      ? { id: null, name: b.client?.name || "Walk-in", phone: b.client?.phone ?? null, has_account: false }
      : { id: u ? String(u._id) : null, name: u ? short(u) : "Customer", phone: u?.phone_number ?? null, has_account: !!u },
    service: { id: String(b.service_id), name: svc?.title || svc?.name || "Service" },
    team_member: emp ? { id: String(emp._id), name: emp.full_name } : null,
    price: b.total_price,
    currency: b.currency || "AUD",
    status: b.status,
    tag: tagOf(b, nextId),
    is_request: !!b.is_request,
    source: b.source ?? "online",
    note: b.notes ?? null,
    paid_in_app: b.payment_status === "paid" || b.payment_status === "partially_refunded",
    payment: {
      status: b.payment_status,
      // In the app: the price paid there (after the deal; points count, WHA pays for them).
      paid_in_app: b.payment ? b.payment.pay_now ?? 0 : 0,
      due_at_venue: b.pos_order_id ? 0 : b.payment ? b.payment.due_at_venue ?? 0 : b.total_price,
      // Collected at the register (/dashboard/pos).
      paid_at_register: !!b.pos_order_id,
      refunded: b.payment?.refunded_amount ?? 0,
      deal: b.payment?.promo_code ? { code: b.payment.promo_code, discount: b.payment.promo_discount ?? 0 } : null,
    },
    proposal: b.proposal?.start_time
      ? {
          start_time: new Date(b.proposal.start_time).toISOString(),
          end_time: new Date(b.proposal.end_time).toISOString(),
          time_text: fmtTime(new Date(b.proposal.start_time), tz),
          date: localDate(new Date(b.proposal.start_time), tz),
          team_member: propEmp ? { id: String(propEmp._id), name: propEmp.full_name } : null,
          note: b.proposal.note ?? null,
        }
      : null,
    cancellation: b.cancellation ? { by: b.cancellation.by, reason: b.cancellation.reason ?? null, fee_percent: b.cancellation.fee_percent ?? 0 } : null,
  };
}

/** Bookings over [from, from + days) in the business's time zone, with a count per day and open requests. */
export async function listBusinessBookings(business: any, from: string, days: number, employeeId: string | null, now = new Date()) {
  const tz = businessTz(business);
  const id = String(business._id);
  const start = dayStart(from, tz);
  const end = dayStart(addDays(from, days), tz);
  const filter: any = { business_id: id, start_time: { $gte: start, $lt: end } };
  if (employeeId) filter.employee_id = new mongoose.Types.ObjectId(employeeId);
  const [rows, requests] = await Promise.all([
    Booking.find(filter).sort({ start_time: 1, _id: 1 }).limit(1000).lean<any[]>(),
    Booking.find({ business_id: id, status: "pending", is_request: true, start_time: { $gt: now } }).sort({ start_time: 1 }).limit(50).lean<any[]>(),
  ]);
  const today = localDate(now, tz);
  const next = rows.find(
    (b) => ["confirmed", "rescheduled"].includes(b.status) && !b.proposal?.start_time && localDate(new Date(b.start_time), tz) === today && new Date(b.end_time) > now,
  );
  const l = await bizLookups([...rows, ...requests]);
  const items = rows.map((b) => bizBookingItem(b, l, tz, next ? String(next._id) : null));
  const counts = new Map<string, number>();
  for (const it of items) if (!["cancel", "bcancel"].includes(it.tag)) counts.set(it.date, (counts.get(it.date) ?? 0) + 1);
  return {
    timezone: tz,
    days: Array.from({ length: days }, (_, i) => addDays(from, i)).map((date) => ({ date, booked: counts.get(date) ?? 0 })),
    items,
    requests: requests.map((b) => bizBookingItem(b, l, tz)),
  };
}

/** One of the business's bookings, or null. */
export async function findBusinessBooking(businessId: string, bookingId: string) {
  if (!mongoose.isValidObjectId(bookingId)) return null;
  return Booking.findOne({ _id: bookingId, business_id: String(businessId) }).lean<any>();
}
