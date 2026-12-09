import mongoose from "mongoose";
import Booking from "@/server/models/Booking.model";
import Business from "@/server/models/Business.model";
import { Service } from "@/server/models/Service.model";
import { Employee } from "@/server/models/Employee.model";
import { auTimeZone, fmtTime, localDate } from "./feedTime";

// A customer's bookings as the app shows them, and the terms for cancelling
// or moving one.
//
// Terms: a business set up in the app has a cancellation policy (free until
// N hours before; later cancellations cost a share of the price). A business
// carried over from the website keeps the website's per-service setting: free
// until N hours before, then no cancelling. "Can't be cancelled" on a service
// applies everywhere. Nothing is charged for a booking that wasn't paid in
// the app; the fee is recorded with the cancellation.

const HOUR = 3_600_000;
const DEFAULT_TZ = "Australia/Sydney";

export const LIVE_STATUSES = ["pending", "confirmed", "rescheduled", "arrived"];
export const CHANGEABLE_STATUSES = ["pending", "confirmed", "rescheduled"];
export const DEAD_STATUSES = ["cancelled", "no_show", "refunded"];

const SERVICE_POLICY_HOURS: Record<string, number> = { anytime: 0, "2h": 2, "5h": 5, "10h": 10, "24h": 24 };

export type Terms = {
  /** "fee": late cancelling costs late_fee_percent; "cutoff": late cancelling isn't allowed. */
  mode: "fee" | "cutoff" | "none";
  free_until_hours: number;
  late_fee_percent: number;
  no_show_fee_percent: number;
  text: string;
};

const hours = (h: number) => (h === 1 ? "1 hour" : `${h} hours`);

export function bookingTerms(business: any, service: any): Terms {
  if (service?.cancellation_policy === "non_cancellable") {
    return { mode: "none", free_until_hours: 0, late_fee_percent: 0, no_show_fee_percent: 0, text: "This booking can't be cancelled." };
  }
  if (business?.verification?.legacy) {
    const h = SERVICE_POLICY_HOURS[service?.cancellation_policy ?? "anytime"] ?? 0;
    return {
      mode: "cutoff",
      free_until_hours: h,
      late_fee_percent: 0,
      no_show_fee_percent: 0,
      text: h ? `Free cancellation up to ${hours(h)} before. After that it can't be cancelled.` : "Free cancellation any time before your booking.",
    };
  }
  const p = business?.cancellation_policy ?? {};
  const num = (v: unknown, d: number) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : d);
  const free = num(p.free_until_hours, 24);
  const late = Math.min(100, num(p.late_fee_percent, 50));
  const noShow = Math.min(100, num(p.no_show_fee_percent, 100));
  let text = typeof p.text === "string" && p.text.trim() ? p.text.trim() : "";
  if (!text) {
    text = free && late ? `Free cancellation up to ${hours(free)} before. Later cancellations are charged ${late}%.` : "Free cancellation any time before your booking.";
    if (noShow) text += ` No-shows are charged ${noShow === 100 ? "in full" : `${noShow}%`}.`;
  }
  return { mode: "fee", free_until_hours: free, late_fee_percent: late, no_show_fee_percent: noShow, text };
}

export type ChangeCheck =
  | { ok: true; late: boolean; fee_percent: number }
  | { ok: false; code: "ALREADY_STARTED" | "CANCEL_NOT_ALLOWED" | "TOO_LATE_TO_CHANGE" | "NOT_CHANGEABLE"; message: string };

/** Whether the customer may cancel (or move) a booking now, and at what cost. */
export function checkChange(booking: any, terms: Terms, action: "cancel" | "move", now = new Date()): ChangeCheck {
  if (!CHANGEABLE_STATUSES.includes(booking.status)) {
    return { ok: false, code: "NOT_CHANGEABLE", message: `This booking is ${booking.status.replace("_", "-")} and can't be changed` };
  }
  const start = new Date(booking.start_time).getTime();
  if (start <= now.getTime()) return { ok: false, code: "ALREADY_STARTED", message: "This booking has already started" };
  // A request the business hasn't accepted can always be withdrawn or moved.
  if (booking.status === "pending") return { ok: true, late: false, fee_percent: 0 };
  if (terms.mode === "none") {
    return action === "cancel"
      ? { ok: false, code: "CANCEL_NOT_ALLOWED", message: terms.text }
      : { ok: false, code: "TOO_LATE_TO_CHANGE", message: "This booking can't be moved. Contact the business." };
  }
  const late = start - now.getTime() < terms.free_until_hours * HOUR;
  if (!late) return { ok: true, late: false, fee_percent: 0 };
  if (action === "move") {
    return { ok: false, code: "TOO_LATE_TO_CHANGE", message: `Bookings can be moved up to ${hours(terms.free_until_hours)} before. Contact the business.` };
  }
  if (terms.mode === "cutoff") return { ok: false, code: "CANCEL_NOT_ALLOWED", message: terms.text };
  return { ok: true, late: true, fee_percent: terms.late_fee_percent };
}

// ── Views ────────────────────────────────────────────────────────────────────

const STATUS_LABEL: Record<string, string> = {
  pending: "Requested",
  confirmed: "Confirmed",
  rescheduled: "Confirmed",
  arrived: "Checked in",
  completed: "Completed",
  cancelled: "Cancelled",
  no_show: "No-show",
  refunded: "Refunded",
};

export const bookingRef = (id: unknown) => `WHA-${String(id).slice(-6).toUpperCase()}`;

function durationText(min: number) {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `${h} hr${h > 1 ? "s" : ""}${m ? ` ${m} min` : ""}`;
}

function rangeText(start: Date, end: Date, tz: string) {
  const a = fmtTime(start, tz);
  const b = fmtTime(end, tz);
  const [aT, aM] = a.split(" ");
  const [bT, bM] = b.split(" ");
  return aM === bM ? `${aT} – ${bT} ${bM}` : `${a} – ${b}`;
}

function dateLong(at: Date, tz: string) {
  return new Intl.DateTimeFormat("en-AU", { timeZone: tz, weekday: "long", day: "numeric", month: "long" }).format(at);
}

type Lookups = { services: Map<string, any>; businesses: Map<string, any>; employees: Map<string, any> };

export async function lookupsFor(bookings: any[]): Promise<Lookups> {
  const ids = (xs: unknown[]) => [...new Set(xs.filter((x) => x && mongoose.isValidObjectId(x)).map(String))];
  const [services, businesses, employees] = await Promise.all([
    Service.find({ _id: { $in: ids(bookings.map((b) => b.service_id)) } }).select("name title images cancellation_policy duration_type").lean<any[]>(),
    Business.find({ _id: { $in: ids(bookings.map((b) => b.business_id)) } })
      .select("business_name slug image venue_images location latitude longitude phone_number mode verification cancellation_policy")
      .lean<any[]>(),
    Employee.find({ _id: { $in: ids(bookings.map((b) => b.employee_id)) } }).select("full_name last_name job_title").lean<any[]>(),
  ]);
  const map = (xs: any[]) => new Map(xs.map((x) => [String(x._id), x]));
  return { services: map(services), businesses: map(businesses), employees: map(employees) };
}

export function bookingCard(b: any, l: Lookups) {
  const svc = l.services.get(String(b.service_id));
  const biz = l.businesses.get(String(b.business_id));
  const tz = auTimeZone(biz?.latitude, biz?.longitude) ?? DEFAULT_TZ;
  const start = new Date(b.start_time);
  const end = new Date(b.end_time);
  return {
    id: String(b._id),
    ref: bookingRef(b._id),
    status: b.status,
    status_label: STATUS_LABEL[b.status] ?? b.status,
    service_name: svc?.title || svc?.name || "Booking",
    business: biz
      ? { id: String(biz._id), name: biz.business_name, slug: biz.slug ?? null, image: biz.image || biz.venue_images?.[0] || null }
      : null,
    start_time: start.toISOString(),
    end_time: end.toISOString(),
    timezone: tz,
    date: localDate(start, tz),
    date_text: dateLong(start, tz),
    time_text: rangeText(start, end, tz),
    total: b.total_price,
    currency: b.currency || "AUD",
  };
}

export function bookingPass(b: any, l: Lookups, now = new Date()) {
  const card = bookingCard(b, l);
  const svc = l.services.get(String(b.service_id));
  const biz = l.businesses.get(String(b.business_id));
  const emp = l.employees.get(String(b.employee_id));
  const terms = bookingTerms(biz, svc);
  const cancel = checkChange(b, terms, "cancel", now);
  const move = checkChange(b, terms, "move", now);
  const minutes = Number(b.duration) || Math.round((Date.parse(card.end_time) - Date.parse(card.start_time)) / 60_000);
  const freeUntil =
    terms.mode !== "none" && terms.free_until_hours
      ? new Date(new Date(b.start_time).getTime() - terms.free_until_hours * HOUR).toISOString()
      : null;
  return {
    ...card,
    duration_minutes: minutes,
    duration_text: durationText(minutes),
    team_member: emp
      ? { id: String(emp._id), name: emp.full_name, job_title: emp.job_title ?? null }
      : null,
    where:
      biz?.mode === "mobile"
        ? { label: "At your place", sub: null }
        : { label: biz?.business_name ?? null, sub: biz?.location ?? null, lat: biz?.latitude ?? null, lng: biz?.longitude ?? null },
    business_phone: biz?.phone_number ?? null,
    items: [{ name: card.service_name, sub: durationText(minutes), price: b.total_price }],
    payment_status: b.payment_status,
    paid_in_app: b.payment_status === "paid" || b.payment_status === "partially_refunded",
    payment: paymentView(b),
    notes: b.notes ?? null,
    policy: {
      text: terms.text,
      free_until: freeUntil,
      can_cancel: cancel.ok,
      cancel_fee_percent: cancel.ok ? cancel.fee_percent : null,
      can_move: move.ok,
    },
    // A new time the business suggested: answer with POST /bookings/:id/proposal.
    proposal: b.proposal?.start_time
      ? {
          start_time: new Date(b.proposal.start_time).toISOString(),
          end_time: new Date(b.proposal.end_time).toISOString(),
          date_text: dateLong(new Date(b.proposal.start_time), card.timezone),
          time_text: rangeText(new Date(b.proposal.start_time), new Date(b.proposal.end_time), card.timezone),
          note: b.proposal.note ?? null,
        }
      : null,
    cancellation: b.cancellation
      ? {
          by: b.cancellation.by,
          at: b.cancellation.at ? new Date(b.cancellation.at).toISOString() : null,
          reason: b.cancellation.reason ?? null,
          late: !!b.cancellation.late,
          fee_percent: b.cancellation.fee_percent ?? 0,
          fee_amount: b.cancellation.fee_amount ?? 0,
        }
      : null,
  };
}

/** How a booking was paid: in the app (and how much), or at the venue. */
export function paymentView(b: any) {
  const p = b.payment;
  if (!p) return { method: "venue", amount_paid: 0, due_at_venue: b.total_price, deposit: false, promo_code: null, promo_discount: 0, points_used: 0, refunded_amount: 0, points_returned: 0 };
  return {
    method: p.method,
    amount_paid: p.amount_paid ?? 0,
    due_at_venue: p.due_at_venue ?? 0,
    deposit: !!p.deposit,
    promo_code: p.promo_code ?? null,
    promo_discount: p.promo_discount ?? 0,
    points_used: p.points_used ?? 0,
    refunded_amount: p.refunded_amount ?? 0,
    points_returned: p.points_returned ?? 0,
  };
}

/** One of the person's bookings, with what it needs for the pass; null when not theirs. */
export async function loadOwnBooking(userId: string, bookingId: string) {
  if (!mongoose.isValidObjectId(bookingId)) return null;
  const b: any = await Booking.findOne({ _id: bookingId, user_id: userId }).lean();
  if (!b) return null;
  const l = await lookupsFor([b]);
  return { booking: b, lookups: l, service: l.services.get(String(b.service_id)), business: l.businesses.get(String(b.business_id)) };
}
