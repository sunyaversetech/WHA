import mongoose from "mongoose";
import Event from "@/server/models/Event.model";
import User from "@/server/models/Auth.model";
import { EventTicketPurchase } from "@/server/models/EventTicketPurchase.model";
import { EventRedemption } from "@/server/models/EventCodeRemtion.model";
import { getStripe } from "./stripeClient";
import { notifyUser } from "./notify";
import { returnPoints, voidEarned } from "./points";
import { addDays, auTimeZone, eventWindow, fmtDay, fmtTime } from "./feedTime";
import logger from "@/lib/logger";

// An organiser's events in the app: sales at a glance, the guest list, and
// what they can do: message guests, pause sales, move the date, cancel (and
// refund everyone), or refund one order. Refunds go back in full, fees
// included, through the same Stripe account that took the payment.

const DEFAULT_TZ = "Australia/Sydney";
export const MAX_GUEST_MESSAGES = 20;
const tzOf = (e: any) => auTimeZone(e?.latitude, e?.longitude) ?? DEFAULT_TZ;
const cents = (aud: number) => Math.round(aud * 100);

const shortName = (u: any) => {
  const parts = String(u?.name || [u?.first_name, u?.last_name].filter(Boolean).join(" ") || "").trim().split(/\s+/);
  return parts[0] ? `${parts[0]}${parts[1] ? ` ${parts[1][0].toUpperCase()}.` : ""}` : "Guest";
};

export function whenText(e: any) {
  const tz = tzOf(e);
  const w = eventWindow(e, tz);
  if (!w) return { date: null, text: "Date to be confirmed", start: null as Date | null, end: null as Date | null };
  return { date: w.date, text: w.allDay ? fmtDay(w.date) : `${fmtDay(w.date)} · ${fmtTime(w.start, tz)}`, start: w.start, end: w.end };
}

async function salesOf(eventIds: unknown[]) {
  const [purchases, regs] = await Promise.all([
    EventTicketPurchase.find({ event: { $in: eventIds } }).select("event status ticketTotal items verifiedKeys uniqueKeys").lean<any[]>(),
    EventRedemption.find({ event: { $in: eventIds } }).select("event status").lean<any[]>(),
  ]);
  return { purchases, regs };
}

/** Sold, capacity, checked in and ticket revenue (refunds left out). */
export function eventStats(e: any, purchases: any[], regs: any[]) {
  const mine = purchases.filter((p) => String(p.event) === String(e._id) && p.status !== "refunded");
  const myRegs = regs.filter((r) => String(r.event) === String(e._id) && r.status !== "cancelled");
  const options: any[] = Array.isArray(e.options) ? e.options : [];
  let sold: number;
  let cap: number | null;
  if (e.price_category === "registration") {
    sold = myRegs.length;
    cap = e.registration_capacity ?? null;
  } else {
    sold = mine.reduce((n, p) => n + (p.items ?? []).reduce((k: number, i: any) => k + (i.quantity || 0), 0), 0);
    cap = options.length ? (options.every((o) => o.capacity != null) ? options.reduce((n, o) => n + Number(o.capacity), 0) : null) : e.max_quantity ?? null;
  }
  const checkedIn = mine.reduce((n, p) => n + (p.verifiedKeys?.length ?? 0), 0) + myRegs.filter((r) => r.status === "verified").length;
  const revenue = Math.round(mine.reduce((n, p) => n + cents(Number(p.ticketTotal) || 0), 0)) / 100;
  return { sold, capacity: cap, checked_in: checkedIn, revenue };
}

export async function listOrganiserEvents(businessId: string, when: "upcoming" | "past", now = new Date()) {
  const events = await Event.find({ user: businessId }).sort({ "dateRange.from": when === "upcoming" ? 1 : -1 }).limit(500).lean<any[]>();
  const rows = events
    .map((e) => ({ e, w: whenText(e) }))
    .filter(({ e, w }) => {
      const over = !!w.end && w.end <= now;
      return when === "upcoming" ? !over && !e.cancelled_at && !e.archived : over || !!e.cancelled_at || !!e.archived;
    })
    .slice(0, 100);
  const { purchases, regs } = await salesOf(rows.map((r) => r.e._id));
  return rows.map(({ e, w }) => ({
    id: String(e._id),
    title: e.title,
    image: e.image ?? null,
    date: w.date,
    when: w.text,
    starts_at: w.start?.toISOString() ?? null,
    ticketing: e.price_category ?? "free",
    sales_paused: !!e.sales_paused,
    cancelled: !!e.cancelled_at,
    archived: !!e.archived,
    ...eventStats(e, purchases, regs),
  }));
}

export async function guestList(e: any) {
  const [purchases, regs] = await Promise.all([
    EventTicketPurchase.find({ event: e._id }).sort({ createdAt: 1 }).lean<any[]>(),
    EventRedemption.find({ event: e._id }).sort({ _id: 1 }).lean<any[]>(),
  ]);
  const users = new Map(
    (await User.find({ _id: { $in: [...purchases.map((p) => p.user), ...regs.map((r) => r.user)] } }).select("name first_name last_name").lean<any[]>()).map((u) => [
      String(u._id),
      u,
    ]),
  );
  const guests = [
    ...purchases.map((p) => {
      const qty = (p.items ?? []).reduce((n: number, i: any) => n + (i.quantity || 0), 0);
      const inCount = p.verifiedKeys?.length ?? 0;
      return {
        id: String(p._id),
        kind: "order" as const,
        name: shortName(users.get(String(p.user))),
        tickets: (p.items ?? []).map((i: any) => `${i.optionName} × ${i.quantity}`).join(", ") || `${qty} ticket${qty === 1 ? "" : "s"}`,
        quantity: qty,
        checked_in: inCount,
        status: p.status === "refunded" ? "refunded" : inCount >= qty && qty > 0 ? "in" : inCount ? "partly_in" : "not_yet",
        order: p.invoiceNumber,
        paid: Number(p.totalAmount) || 0,
        can_refund: p.status !== "refunded" && inCount === 0,
      };
    }),
    ...regs.map((r) => ({
      id: String(r._id),
      kind: "registration" as const,
      name: shortName(users.get(String(r.user))),
      tickets: "Registration",
      quantity: 1,
      checked_in: r.status === "verified" ? 1 : 0,
      status: r.status === "cancelled" ? "refunded" : r.status === "verified" ? "in" : "not_yet",
      order: r.uniqueKey,
      paid: 0,
      can_refund: r.status === "pending",
    })),
  ];
  return guests;
}

/** Everyone holding tickets or a registration that still counts. */
async function guestIds(eventId: unknown): Promise<string[]> {
  const [buyers, regs] = await Promise.all([
    EventTicketPurchase.distinct("user", { event: eventId, status: { $ne: "refunded" } }),
    EventRedemption.distinct("user", { event: eventId, status: { $ne: "cancelled" } }),
  ]);
  return [...new Set([...buyers, ...regs].map(String))];
}

export async function messageGuests(e: any, text: string): Promise<{ ok: true; sent: number } | { ok: false; code: string; message: string; status: number }> {
  const claimed = await Event.updateOne(
    { _id: e._id, $or: [{ guest_messages_sent: { $exists: false } }, { guest_messages_sent: { $lt: MAX_GUEST_MESSAGES } }] },
    { $inc: { guest_messages_sent: 1 } },
  );
  if (!claimed.modifiedCount) return { ok: false, status: 429, code: "TOO_MANY_MESSAGES", message: `Up to ${MAX_GUEST_MESSAGES} messages can be sent about one event` };
  const ids = await guestIds(e._id);
  let sent = 0;
  for (const u of ids) {
    if (await notifyUser(u, { kind: "business_message", title: e.title, body: text, href: `/event/${e._id}`, related_id: String(e._id) })) sent++;
  }
  return { ok: true, sent };
}

type MoveTo = { date: string; start_time?: string | null; end_time?: string | null };

/** The fields a move changes, keeping the span of a multi-day event, and the event as it would be. */
export function planMove(e: any, to: MoveTo) {
  const from = String(e.dateRange?.from ?? "").slice(0, 10);
  const until = String(e.dateRange?.to ?? from).slice(0, 10);
  const span = /^\d{4}-\d{2}-\d{2}$/.test(from) && /^\d{4}-\d{2}-\d{2}$/.test(until) ? Math.max(0, Math.round((Date.parse(until) - Date.parse(from)) / 86_400_000)) : 0;
  const set: Record<string, unknown> = { "dateRange.from": to.date, "dateRange.to": addDays(to.date, span), date: new Date(`${to.date}T00:00:00Z`) };
  if (to.start_time !== undefined) set.startTime = to.start_time;
  if (to.end_time !== undefined) set.endTime = to.end_time;
  const preview = {
    ...e,
    dateRange: { from: set["dateRange.from"], to: set["dateRange.to"] },
    startTime: to.start_time !== undefined ? to.start_time : e.startTime,
    endTime: to.end_time !== undefined ? to.end_time : e.endTime,
  };
  return { set, preview };
}

/** Move to a new date (and times). Guests are told. */
export async function moveEvent(e: any, to: MoveTo) {
  const { set } = planMove(e, to);
  const after: any = await Event.findOneAndUpdate({ _id: e._id }, { $set: set }, { returnDocument: "after" }).lean();
  const w = whenText(after);
  const ids = await guestIds(e._id);
  for (const u of ids) {
    await notifyUser(u, {
      kind: "event_changed",
      title: `${after.title} has a new date`,
      body: `Now ${w.text}. Your tickets still work.`,
      href: `/event/${e._id}`,
      related_id: String(e._id),
    });
  }
  return { event: after, told: ids.length };
}

export type RefundResult = { ok: true; amount: number } | { ok: false; error: string };

/** Refund one order in full and give its places back. Never throws. */
export async function refundOrder(purchaseId: unknown, reason: string): Promise<RefundResult> {
  const p: any = await EventTicketPurchase.findById(purchaseId).lean();
  if (!p || p.status === "refunded") return { ok: false, error: "Already refunded" };
  // Claim it first, so a double tap can't refund twice.
  const claimed = await EventTicketPurchase.updateOne({ _id: p._id, status: { $ne: "refunded" } }, { $set: { status: "refunded", refunded_at: new Date() } });
  if (!claimed.modifiedCount) return { ok: false, error: "Already refunded" };
  try {
    if (Number(p.totalAmount) > 0 && p.paymentIntentId) {
      await getStripe().refunds.create(
        { payment_intent: p.paymentIntentId, metadata: { purchase_id: String(p._id), reason } },
        { idempotencyKey: `ticket-refund-${p._id}` },
      );
    }
  } catch (err: any) {
    const error = String(err?.message ?? err).slice(0, 300);
    logger.error({ err, purchase: String(p._id) }, "Ticket refund failed");
    await EventTicketPurchase.updateOne({ _id: p._id }, { $set: { status: p.status, refund_error: error }, $unset: { refunded_at: "" } });
    return { ok: false, error };
  }
  await EventTicketPurchase.updateOne({ _id: p._id }, { $set: { refund_amount: Number(p.totalAmount) || 0 }, $unset: { refund_error: "" } });
  // Give the places back.
  const e: any = await Event.findById(p.event).select("options").lean();
  for (const i of p.items ?? []) {
    if (e?.options?.some((o: any) => String(o._id) === String(i.optionId))) {
      await Event.updateOne({ _id: p.event, "options._id": i.optionId }, { $inc: { "options.$.sold": -(i.quantity || 0) } });
    } else {
      await Event.updateOne({ _id: p.event }, { $inc: { sold_quantity: -(i.quantity || 0) } });
    }
  }
  await voidEarned("ticket", String(p._id));
  // Points that paid part of it come back.
  if (p.points_used > 0) await returnPoints(String(p.user), p.points_used, String(p._id), "ticket refund");
  return { ok: true, amount: Number(p.totalAmount) || 0 };
}

export async function cancelRegistration(regId: unknown): Promise<boolean> {
  const r: any = await EventRedemption.findOneAndUpdate({ _id: regId, status: "pending" }, { $set: { status: "cancelled" } }, { returnDocument: "after" }).lean();
  if (!r) return false;
  await Event.updateOne({ _id: r.event, registration_sold: { $gt: 0 } }, { $inc: { registration_sold: -1 } });
  return true;
}

/** Cancel the event: refund every order, cancel registrations, take it off WHA, tell everyone. */
export async function cancelEvent(e: any, reason: string | null) {
  const who = await guestIds(e._id);
  await Event.updateOne({ _id: e._id }, { $set: { cancelled_at: new Date(), archived: true, sales_paused: true } });
  const purchases = await EventTicketPurchase.find({ event: e._id, status: { $ne: "refunded" } }).select("_id").lean<any[]>();
  let refunded = 0;
  const failed: string[] = [];
  for (const p of purchases) {
    const r = await refundOrder(p._id, "event_cancelled");
    if (r.ok) refunded++;
    else failed.push(String(p._id));
  }
  const regs = await EventRedemption.find({ event: e._id, status: "pending" }).select("_id").lean<any[]>();
  let cancelled = 0;
  for (const r of regs) if (await cancelRegistration(r._id)) cancelled++;
  const w = whenText(e);
  for (const u of who) {
    await notifyUser(u, {
      kind: "event_changed",
      title: `${e.title} is cancelled`,
      body: `The organiser cancelled it${w.date ? ` (${w.text})` : ""}.${reason ? ` Reason: ${reason}.` : ""} Paid tickets are refunded in full; it can take 5–10 days to reach your card.`,
      href: `/event/${e._id}`,
      related_id: String(e._id),
      dedupe_key: `event_cancelled:${e._id}:${u}`,
    });
  }
  return { refunded, refund_failed: failed, registrations_cancelled: cancelled, told: who.length };
}

export const isObjectId = (v: unknown): v is string => typeof v === "string" && mongoose.isValidObjectId(v);
