import mongoose from "mongoose";
import Event from "@/server/models/Event.model";
import Business from "@/server/models/Business.model";
import EventAlert from "@/server/models/EventAlert.model";
import SlotWaitlist from "@/server/models/SlotWaitlist.model";
import BusinessFollow from "@/server/models/BusinessFollow.model";
import { Service } from "@/server/models/Service.model";
import AppNotification from "@/server/models/AppNotification.model";
import { notifyUser } from "./notify";
import { isPubliclyVisible } from "./businessSetup";
import { computeAvailableSlotsForService } from "./availableSlots";
import { auTimeZone, eventWindow, fmtDay, fmtTime, localDate } from "./feedTime";

// Reminders, waitlists and follows: what a person asked to hear about, and the
// scheduled checks that tell them (run by POST /api/cron/notifications).

const DEFAULT_TZ = "Australia/Sydney";
const BATCH = 500;
/** New events are announced to followers if they were added this recently. */
export const ANNOUNCE_WITHIN_HOURS = 48;

/** The date checkout compares release and close dates with (see eventTicketPricing). */
export const saleToday = (now = new Date()) => now.toISOString().split("T")[0];

const remainingOf = (o: any) => (o?.capacity != null ? Number(o.capacity) - (o.sold || 0) - (o.held || 0) : Infinity);

/** Ticket state of an event for alerts: on sale yet, and which options are sold out. */
export function ticketState(e: any, now = new Date()) {
  const today = saleToday(now);
  const options: any[] = Array.isArray(e?.options) ? e.options : [];
  const open = options.filter((o) => !(o.close_date && String(o.close_date) < today));
  const released = open.filter((o) => !o.release_date || String(o.release_date) <= today);
  const upcoming = open.filter((o) => o.release_date && String(o.release_date) > today).map((o) => String(o.release_date)).sort();
  const registration = e?.price_category === "registration";
  const regFull = registration && e.registration_capacity != null && (e.registration_sold || 0) >= e.registration_capacity;
  return {
    /** Tickets are sold in WHA but none is on sale yet. */
    presale: e?.price_category === "paid" && options.length > 0 && released.length === 0 && upcoming.length > 0,
    sale_date: upcoming[0] ?? null,
    on_sale: registration ? !regFull : released.length > 0,
    soldOut: (optionId: string | null) => {
      if (!optionId) return registration ? regFull : false;
      const o = options.find((x) => String(x._id) === optionId);
      return !!o && remainingOf(o) <= 0;
    },
    hasOption: (optionId: string) => options.some((x) => String(x._id) === optionId),
    available: (optionId: string | null) => {
      if (!optionId) return registration && !regFull;
      const o = released.find((x) => String(x._id) === optionId);
      return !!o && remainingOf(o) > 0;
    },
  };
}

const eventTz = (e: any) => auTimeZone(e?.latitude, e?.longitude) ?? DEFAULT_TZ;

export async function loadAlertableEvent(eventId: string) {
  if (!mongoose.isValidObjectId(eventId)) return null;
  const e: any = await Event.findOne({ _id: eventId, archived: { $ne: true } }).lean();
  if (!e) return null;
  const biz: any = e.user ? await Business.findById(e.user).select("status verification isblocked deletedAt").lean() : null;
  if (biz && (!isPubliclyVisible(biz) || biz.isblocked || biz.deletedAt)) return null;
  return e;
}

/** Whether the event has finished starting (people can't be reminded about the past). */
export function eventStarted(e: any, now = new Date()) {
  const w = eventWindow(e, eventTz(e));
  return !w || w.start <= now;
}

// ── Scheduled checks ────────────────────────────────────────────────────────

async function pendingAlerts(kind: string) {
  return EventAlert.find({ kind, notified_at: null }).limit(BATCH).lean<any[]>();
}

/** Mark sent first, so overlapping runs don't send twice; then tell the person. */
async function sendOnce(alertId: unknown, userId: string, n: Parameters<typeof notifyUser>[1]) {
  const marked = await EventAlert.updateOne({ _id: alertId, notified_at: null }, { $set: { notified_at: new Date() } });
  if (!marked.modifiedCount) return false;
  return notifyUser(userId, n);
}

/** "Tickets on sale now" for people who asked. */
export async function onSaleAlerts(now: Date): Promise<number> {
  const alerts = await pendingAlerts("on_sale");
  if (!alerts.length) return 0;
  const events = await Event.find({ _id: { $in: alerts.map((a) => a.event_id) } }).lean<any[]>();
  const byId = new Map(events.map((e) => [String(e._id), e]));
  let sent = 0;
  for (const a of alerts) {
    const e = byId.get(String(a.event_id));
    if (!e || e.archived) {
      await EventAlert.updateOne({ _id: a._id }, { $set: { notified_at: now } });
      continue;
    }
    if (!ticketState(e, now).on_sale) continue;
    const w = eventWindow(e, eventTz(e));
    const when = w ? ` · ${fmtDay(w.date)}${w.time ? `, ${fmtTime(w.start, eventTz(e))}` : ""}` : "";
    if (
      await sendOnce(a._id, String(a.user_id), {
        kind: "tickets_on_sale",
        title: "Tickets on sale now",
        body: `${e.title}${when}. You asked us to remind you.`,
        href: `/event/${e._id}`,
        related_id: String(e._id),
        dedupe_key: `tickets_on_sale:${e._id}:${a.user_id}`,
      })
    )
      sent++;
  }
  return sent;
}

/** Sold-out tickets available again: everyone waiting hears at once. */
export async function ticketWaitlistAlerts(now: Date): Promise<number> {
  const alerts = await pendingAlerts("waitlist");
  if (!alerts.length) return 0;
  const events = await Event.find({ _id: { $in: alerts.map((a) => a.event_id) } }).lean<any[]>();
  const byId = new Map(events.map((e) => [String(e._id), e]));
  let sent = 0;
  for (const a of alerts) {
    const e = byId.get(String(a.event_id));
    if (!e || e.archived || eventStarted(e, now)) {
      await EventAlert.updateOne({ _id: a._id }, { $set: { notified_at: now } });
      continue;
    }
    const optionId = a.option_id ? String(a.option_id) : null;
    if (!ticketState(e, now).available(optionId)) continue;
    const option = optionId ? (e.options ?? []).find((o: any) => String(o._id) === optionId) : null;
    if (
      await sendOnce(a._id, String(a.user_id), {
        kind: "waitlist_open",
        title: option ? `${option.name} tickets are available` : "Places are available",
        body: `${e.title}: some ${option ? "tickets" : "places"} just came back. Get them before they go.`,
        href: `/event/${e._id}`,
        related_id: String(e._id),
      })
    )
      sent++;
  }
  return sent;
}

/** A full time of a service has a spot again. */
export async function slotWaitlistAlerts(now: Date): Promise<number> {
  await SlotWaitlist.updateMany({ notified_at: null, start_time: { $lte: now } }, { $set: { notified_at: now } });
  const waiting = await SlotWaitlist.find({ notified_at: null, start_time: { $gt: now } }).limit(BATCH).lean<any[]>();
  if (!waiting.length) return 0;
  const services = await Service.find({ _id: { $in: waiting.map((w) => w.service_id) } }).lean<any[]>();
  const businesses = await Business.find({ _id: { $in: waiting.map((w) => w.business_id).filter((id) => mongoose.isValidObjectId(id)) } })
    .select("business_name latitude longitude booking_rules")
    .lean<any[]>();
  const svcOf = new Map(services.map((s) => [String(s._id), s]));
  const bizOf = new Map(businesses.map((b) => [String(b._id), b]));
  // One slot lookup per service and day.
  const free = new Map<string, Set<number>>();
  let sent = 0;
  for (const w of waiting) {
    const svc = svcOf.get(String(w.service_id));
    const biz = bizOf.get(String(w.business_id));
    if (!svc || !biz) continue;
    const tz = auTimeZone(biz.latitude, biz.longitude) ?? DEFAULT_TZ;
    const date = localDate(new Date(w.start_time), tz);
    const key = `${w.service_id}:${date}`;
    if (!free.has(key)) {
      const res = await computeAvailableSlotsForService(svc, {
        date,
        timezone: tz,
        business_id: String(w.business_id),
        step_minutes: biz.booking_rules?.slot_interval_minutes,
      });
      free.set(key, new Set(res.available_slots.map((s) => Date.parse(s))));
    }
    if (!free.get(key)!.has(new Date(w.start_time).getTime())) continue;
    const marked = await SlotWaitlist.updateOne({ _id: w._id, notified_at: null }, { $set: { notified_at: now } });
    if (!marked.modifiedCount) continue;
    const start = new Date(w.start_time);
    if (
      await notifyUser(String(w.user_id), {
        kind: "waitlist_open",
        title: "A spot opened up",
        body: `${svc.title || svc.name} with ${biz.business_name} · ${fmtDay(date)}, ${fmtTime(start, tz)}. Book it before someone else does.`,
        href: `/provider/${w.business_id}`,
        related_id: String(w.service_id),
      })
    )
      sent++;
  }
  return sent;
}

/** Followers hear about an organiser's new events, once each. */
export async function newEventAnnouncements(now: Date): Promise<number> {
  const fresh = await Event.find({
    archived: { $ne: true },
    followers_notified_at: null,
    createdAt: { $gte: new Date(now.getTime() - ANNOUNCE_WITHIN_HOURS * 3_600_000) },
  })
    .select("title user dateRange date startTime endTime latitude longitude createdAt")
    .limit(100)
    .lean<any[]>();
  let sent = 0;
  for (const e of fresh) {
    const claimed = await Event.updateOne({ _id: e._id, followers_notified_at: null }, { $set: { followers_notified_at: now } });
    if (!claimed.modifiedCount || !e.user || eventStarted(e, now)) continue;
    const biz: any = await Business.findById(e.user).select("business_name status verification isblocked deletedAt").lean();
    if (!biz || !isPubliclyVisible(biz) || biz.isblocked || biz.deletedAt) continue;
    const followers = await BusinessFollow.find({ business_id: e.user }).select("user_id").lean<any[]>();
    if (!followers.length) continue;
    const keys = followers.map((f) => `new_event:${e._id}:${f.user_id}`);
    const done = new Set((await AppNotification.find({ dedupe_key: { $in: keys } }).select("dedupe_key").lean<any[]>()).map((x) => x.dedupe_key));
    const w = eventWindow(e, eventTz(e));
    for (const f of followers) {
      if (done.has(`new_event:${e._id}:${f.user_id}`)) continue;
      if (
        await notifyUser(String(f.user_id), {
          kind: "new_event_followed",
          title: `New from ${biz.business_name}`,
          body: `${e.title}${w ? ` · ${fmtDay(w.date)}` : ""}`,
          href: `/event/${e._id}`,
          related_id: String(e._id),
          dedupe_key: `new_event:${e._id}:${f.user_id}`,
        })
      )
        sent++;
    }
  }
  return sent;
}

/** People who asked for a reminder the day before (for the event reminder job). */
export async function beforeAlertUsers(eventId: unknown): Promise<string[]> {
  const rows = await EventAlert.find({ event_id: eventId, kind: "before" }).select("user_id").lean<any[]>();
  return rows.map((r) => String(r.user_id));
}
