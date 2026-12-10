import mongoose from "mongoose";
import Booking from "@/server/models/Booking.model";
import Business from "@/server/models/Business.model";
import { Service } from "@/server/models/Service.model";
import Event from "@/server/models/Event.model";
import { EventTicketPurchase } from "@/server/models/EventTicketPurchase.model";
import { EventRedemption } from "@/server/models/EventCodeRemtion.model";
import { Review } from "@/server/models/Review.model";
import AppNotification from "@/server/models/AppNotification.model";
import { notifyUser } from "./notify";
import { notifyCustomerOfChange } from "./bookingNotices";
import { claimsEndingSoon } from "./deals";
import { pointsLandedNotices, settleStaleTicketPoints } from "./points";
import { getStripe } from "./stripeClient";
import { HOLD_DAYS, expireCheckouts, settleCancelled } from "./bookingMoney";
import { beforeAlertUsers, newEventAnnouncements, onSaleAlerts, slotWaitlistAlerts, ticketWaitlistAlerts } from "./eventAlerts";
import { Redemption } from "@/server/models/CouponCodeRedemtion.model";
import { addDays, auTimeZone, eventWindow, fmtDay, fmtTime, localDate } from "./feedTime";

// Notices sent on a schedule (POST /api/cron/notifications, every 15 minutes).
// Each job is safe to run again: bookings are claimed with is_reminder_sent, the
// rest carry a dedupe key, so an overlapping or repeated run sends nothing twice.

const HOUR = 3_600_000;
const DEFAULT_TZ = "Australia/Sydney";
const BATCH = 500;

/** Reminders go out up to a day ahead, and only for things booked at least this long before. */
export const REMIND_AHEAD_HOURS = 24;
export const REMIND_MIN_LEAD_HOURS = 12;
/** Review prompts start this long after a booking ends and stop after REVIEW_WINDOW_HOURS. */
export const REVIEW_DELAY_HOURS = 2;
export const REVIEW_WINDOW_HOURS = 48;

const LIVE_BOOKING = ["confirmed", "rescheduled"];

const tzOf = (doc: any) => auTimeZone(doc?.latitude, doc?.longitude) ?? DEFAULT_TZ;

function whenText(start: Date, now: Date, tz: string) {
  const day = localDate(start, tz);
  const word = day === localDate(now, tz) ? "today" : day === addDays(localDate(now, tz), 1) ? "tomorrow" : fmtDay(day);
  return { word, line: `${fmtDay(day)}, ${fmtTime(start, tz)}` };
}

async function lookups(bookings: any[]) {
  const [services, businesses] = await Promise.all([
    Service.find({ _id: { $in: bookings.map((b) => b.service_id) } }).select("title name").lean<any[]>(),
    Business.find({ _id: { $in: bookings.map((b) => b.business_id).filter((id) => mongoose.isValidObjectId(id)) } })
      .select("business_name latitude longitude")
      .lean<any[]>(),
  ]);
  return {
    service: new Map(services.map((s) => [String(s._id), s.title || s.name || "your booking"])),
    business: new Map(businesses.map((b) => [String(b._id), b])),
  };
}

/** "Your booking is tomorrow": live bookings starting within a day. */
export async function bookingReminders(now: Date): Promise<number> {
  const due = await Booking.find({
    status: { $in: LIVE_BOOKING },
    is_reminder_sent: { $ne: true },
    start_time: { $gt: now, $lte: new Date(now.getTime() + REMIND_AHEAD_HOURS * HOUR) },
    $expr: { $gte: [{ $subtract: ["$start_time", "$created_at"] }, REMIND_MIN_LEAD_HOURS * HOUR] },
  })
    .select("user_id business_id service_id start_time")
    .limit(BATCH)
    .lean<any[]>();
  if (!due.length) return 0;
  const { service, business } = await lookups(due);
  let sent = 0;
  for (const b of due) {
    // Claim it first, so two overlapping runs can't both send.
    const claimed = await Booking.updateOne({ _id: b._id, is_reminder_sent: { $ne: true } }, { $set: { is_reminder_sent: true } });
    if (!claimed.modifiedCount) continue;
    const biz = business.get(String(b.business_id));
    const tz = tzOf(biz);
    const when = whenText(new Date(b.start_time), now, tz);
    const ok = await notifyUser(String(b.user_id), {
      kind: "booking_reminder",
      title: `Your booking is ${when.word}`,
      body: `${service.get(String(b.service_id)) ?? "Your booking"}${biz ? ` with ${biz.business_name}` : ""} · ${when.line}`,
      href: `/booking/${b._id}`,
      related_id: String(b._id),
      dedupe_key: `booking_reminder:${b._id}`,
    });
    if (ok) sent++;
  }
  return sent;
}

async function alreadySent(keys: string[]): Promise<Set<string>> {
  if (!keys.length) return new Set();
  const found = await AppNotification.find({ dedupe_key: { $in: keys } }).select("dedupe_key").lean<any[]>();
  return new Set(found.map((f) => f.dedupe_key));
}

/** Ticket holders and registered guests of events starting within a day. */
export async function eventReminders(now: Date): Promise<number> {
  const today = localDate(now, DEFAULT_TZ);
  // Stored dates are "YYYY-MM-DD" or ISO strings; a day of slack either side.
  const events = await Event.find({
    archived: { $ne: true },
    "dateRange.from": { $gte: addDays(today, -1), $lt: addDays(today, 3) },
  })
    .select("title dateRange date startTime endTime latitude longitude")
    .lean<any[]>();
  const soon = events
    .map((e) => ({ e, tz: tzOf(e), w: eventWindow(e, tzOf(e)) }))
    .filter((x) => x.w && x.w.start > now && x.w.start.getTime() <= now.getTime() + REMIND_AHEAD_HOURS * HOUR);
  let sent = 0;
  for (const { e, tz, w } of soon) {
    const [buyers, guests, asked] = await Promise.all([
      EventTicketPurchase.distinct("user", { event: e._id, status: { $ne: "refunded" } }),
      EventRedemption.distinct("user", { event: e._id, status: { $ne: "cancelled" } }),
      beforeAlertUsers(e._id),
    ]);
    const holders = new Set([...buyers, ...guests].map(String));
    const people = [...new Set([...holders, ...asked])];
    // The date is in the key, so a moved event reminds again for its new date.
    const keyOf = (u: string) => `event_reminder:${e._id}:${w!.date}:${u}`;
    const done = await alreadySent(people.map(keyOf));
    const day = whenText(w!.start, now, tz);
    for (const u of people) {
      if (done.has(keyOf(u))) continue;
      const ok = await notifyUser(u, {
        kind: "event_reminder",
        title: `${e.title} is ${day.word}`,
        body: `${w!.allDay ? fmtDay(w!.date) : day.line}.${holders.has(u) ? " Your tickets are in the app." : " You asked us to remind you."}`,
        href: `/event/${e._id}`,
        related_id: String(e._id),
        dedupe_key: keyOf(u),
      });
      if (ok) sent++;
    }
  }
  return sent;
}

/** "How was your …?": bookings that ended a little while ago and haven't been reviewed. */
export async function reviewPrompts(now: Date): Promise<number> {
  const ended = await Booking.find({
    status: { $in: [...LIVE_BOOKING, "arrived", "completed"] },
    end_time: { $gte: new Date(now.getTime() - REVIEW_WINDOW_HOURS * HOUR), $lte: new Date(now.getTime() - REVIEW_DELAY_HOURS * HOUR) },
  })
    .select("user_id business_id service_id start_time")
    .limit(BATCH)
    .lean<any[]>();
  const keyOf = (b: any) => `review_prompt:booking:${b._id}`;
  const done = await alreadySent(ended.map(keyOf));
  const todo = ended.filter((b) => !done.has(keyOf(b)));
  if (!todo.length) return 0;
  const { service, business } = await lookups(todo);
  let sent = 0;
  for (const b of todo) {
    const reviewed = await Review.exists({ business_id: String(b.business_id), user: b.user_id, created_at: { $gte: b.start_time } });
    if (reviewed) continue;
    const biz = business.get(String(b.business_id));
    if (!biz) continue;
    const ok = await notifyUser(String(b.user_id), {
      kind: "review_prompt",
      title: `How was your ${service.get(String(b.service_id)) ?? "booking"}?`,
      body: `Rate ${biz.business_name} and help others choose.`,
      href: "/to-review",
      related_id: String(b._id),
      dedupe_key: keyOf(b),
    });
    if (ok) sent++;
  }
  return sent;
}

/** "Deal ending soon": claimed, unused deals ending within two days. */
export async function dealEndingReminders(now: Date): Promise<number> {
  const due = await claimsEndingSoon(now, BATCH);
  if (!due.length) return 0;
  const businesses = await Business.find({ _id: { $in: due.map((d) => d.claim.business) } })
    .select("business_name latitude longitude")
    .lean<any[]>();
  const bizOf = new Map(businesses.map((b) => [String(b._id), b]));
  let sent = 0;
  for (const { claim, deal } of due) {
    const marked = await Redemption.updateOne({ _id: claim._id, endingNoticeSent: { $ne: true } }, { $set: { endingNoticeSent: true } });
    if (!marked.modifiedCount) continue;
    const biz = bizOf.get(String(claim.business));
    const tz = tzOf(biz);
    const ends = new Date(deal.valid_till);
    const ok = await notifyUser(String(claim.user), {
      kind: "deal_ending",
      title: "Deal ending soon",
      body: `${deal.title}${biz ? ` from ${biz.business_name}` : ""} ends ${whenText(ends, now, tz).word === "today" ? "today" : fmtDay(localDate(ends, tz))}. Use code ${claim.uniqueKeys?.[0] ?? ""}.`,
      href: "/deals",
      related_id: String(claim._id),
      dedupe_key: `deal_ending:${claim._id}`,
    });
    if (ok) sent++;
  }
  return sent;
}

/** Requests the business never answered: cancelled at their start time, and the customer told. */
export async function expireRequests(now: Date): Promise<number> {
  // At the start time, or sooner when a card hold would run out (Stripe keeps one 7 days).
  const stale = await Booking.find({
    status: "pending",
    is_request: true,
    $or: [{ start_time: { $lte: now } }, { payment_status: "authorized", created_at: { $lte: new Date(now.getTime() - HOLD_DAYS * 86_400_000) } }],
  })
    .select("_id")
    .limit(BATCH)
    .lean<any[]>();
  let sent = 0;
  for (const b of stale) {
    const done = await Booking.updateOne(
      { _id: b._id, status: "pending" },
      { $set: { status: "cancelled", cancellation: { by: "system", at: now, reason: "The business didn't reply in time", late: false, fee_percent: 0, fee_amount: 0 } } },
    );
    if (!done.modifiedCount) continue;
    await settleCancelled(b._id, 0);
    await notifyCustomerOfChange(String(b._id), "expired");
    sent++;
  }
  return sent;
}

export type JobResult = { job: string; sent: number; error?: string };

export const NOTIFICATION_JOBS: Record<string, (now: Date) => Promise<number>> = {
  booking_reminders: bookingReminders,
  event_reminders: eventReminders,
  review_prompts: reviewPrompts,
  expire_requests: expireRequests,
  deal_endings: dealEndingReminders,
  tickets_on_sale: onSaleAlerts,
  ticket_waitlists: ticketWaitlistAlerts,
  slot_waitlists: slotWaitlistAlerts,
  new_events_for_followers: newEventAnnouncements,
  points_landed: pointsLandedNotices,
  expire_checkouts: expireCheckouts,
  ticket_points: (now: Date) =>
    settleStaleTicketPoints(now, async (pi) => (await getStripe().paymentIntents.retrieve(pi)).status),
};

/** Run every job; one failing doesn't stop the others. */
export async function runNotificationJobs(now = new Date()): Promise<JobResult[]> {
  const out: JobResult[] = [];
  for (const [job, run] of Object.entries(NOTIFICATION_JOBS)) {
    try {
      out.push({ job, sent: await run(now) });
    } catch (err: any) {
      out.push({ job, sent: 0, error: String(err?.message ?? err).slice(0, 200) });
    }
  }
  return out;
}
