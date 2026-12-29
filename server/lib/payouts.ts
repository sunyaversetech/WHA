import mongoose from "mongoose";
import Business from "@/server/models/Business.model";
import Booking from "@/server/models/Booking.model";
import Event from "@/server/models/Event.model";
import { EventTicketPurchase } from "@/server/models/EventTicketPurchase.model";
import { Service } from "@/server/models/Service.model";
import Payout from "@/server/models/Payout.model";
import { getStripe, stripeConfigured } from "./stripeClient";
import { notifyBusiness } from "./notify";
import { addDays, auTimeZone, dayStart, eventWindow, localDate } from "./feedTime";
import { overridePercentFor } from "./fees";
import logger from "@/lib/logger";

// Weekly payouts (POST /api/cron/payouts, Mondays): each business with a
// Stripe payout account gets a transfer for paid bookings that are over and
// ticket sales for events that have ended, minus WHA's 5% fee (or the
// business's special rate, see feePercentFor). Sales made in
// the app and on the website both count, but only from PAYOUTS_START_DATE:
// anything sold before that is settled the way it was before. Nothing is paid
// twice: each booking or sale records its payout.

export const WHA_FEE_PERCENT = 5;
export const FEE_NOTE = "WHA fee is 5% per paid booking or ticket. Payouts go out every Monday for completed bookings and past events.";
const TZ = "Australia/Sydney";

const cents = (aud: number) => Math.round(aud * 100);
const aud = (c: number) => Math.round(c) / 100;
const feeOf = (gross: number, percent: number = WHA_FEE_PERCENT) => aud(Math.round((cents(gross) * percent) / 100));

/**
 * The WHA fee percent for one business at a moment: its special rate when one
 * is in force (Fees & plans → Special rates), else WHA_FEE_PERCENT. Payouts
 * and the earnings screen both use this, so previews match what is paid.
 */
export async function feePercentFor(businessId: string, at: Date = new Date()): Promise<number> {
  return (await overridePercentFor(businessId, at)) ?? WHA_FEE_PERCENT;
}

/** FEE_NOTE for any rate; the same text as FEE_NOTE at the default rate. */
export const feeNote = (percent: number) =>
  `WHA fee is ${percent}% per paid booking or ticket. Payouts go out every Monday for completed bookings and past events.`;

/** When payouts start counting sales (env PAYOUTS_START_DATE, YYYY-MM-DD); null: payouts are off. */
export function payoutsStart(): Date | null {
  const raw = process.env.PAYOUTS_START_DATE;
  if (!raw || !/^\d{4}-\d{2}-\d{2}$/.test(raw)) return null;
  return dayStart(raw, TZ);
}

/** The Monday (Sydney) of the week `at` falls in. */
export function mondayOf(at: Date): string {
  const today = localDate(at, TZ);
  const [y, m, d] = today.split("-").map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0 Sunday
  return addDays(today, -((dow + 6) % 7));
}

/** What a paid booking leaves the business: its price after the deal, less refunds (money and points). */
export function bookingKept(b: any): number {
  const p = b.payment ?? {};
  return Math.max(0, aud(cents(p.pay_now ?? 0) - cents(p.refunded_amount ?? 0) - (p.points_returned ?? 0)));
}

type Item = { type: "booking" | "ticket"; id: mongoose.Types.ObjectId; title: string; gross: number; fee: number; net: number };

/**
 * Paid, finished and not yet paid out, for one business. `feePercent` is the
 * business's rate (feePercentFor); when a caller has not looked it up, it is
 * looked up here.
 */
export async function dueItems(businessId: string, now: Date, start: Date, feePercent?: number): Promise<Item[]> {
  const percent = feePercent ?? (await feePercentFor(businessId, now));
  const [bookings, events] = await Promise.all([
    Booking.find({
      business_id: businessId,
      payment: { $exists: true },
      payment_status: { $in: ["paid", "partially_refunded"] },
      payout_id: null,
      end_time: { $lte: now },
      created_at: { $gte: start },
    })
      .limit(2000)
      .lean<any[]>(),
    Event.find({ user: businessId }).select("title dateRange date startTime endTime latitude longitude").limit(2000).lean<any[]>(),
  ]);
  const ended = events.filter((e) => {
    const w = eventWindow(e, auTimeZone(e.latitude, e.longitude) ?? TZ);
    return w && w.end <= now;
  });
  const sales = ended.length
    ? await EventTicketPurchase.find({ event: { $in: ended.map((e) => e._id) }, status: { $ne: "refunded" }, payout_id: null, createdAt: { $gte: start } })
        .limit(5000)
        .lean<any[]>()
    : [];
  const services = new Map(
    (await Service.find({ _id: { $in: bookings.map((b) => b.service_id) } }).select("name title").lean<any[]>()).map((s) => [String(s._id), s.title || s.name]),
  );
  const titles = new Map(ended.map((e) => [String(e._id), e.title]));
  const items: Item[] = [];
  for (const b of bookings) {
    const gross = bookingKept(b);
    if (gross > 0) items.push({ type: "booking", id: b._id, title: services.get(String(b.service_id)) ?? "Booking", gross, fee: feeOf(gross, percent), net: aud(cents(gross) - cents(feeOf(gross, percent))) });
  }
  for (const s of sales) {
    const gross = Number(s.ticketTotal) || 0;
    if (gross > 0) items.push({ type: "ticket", id: s._id, title: titles.get(String(s.event)) ?? "Tickets", gross, fee: feeOf(gross, percent), net: aud(cents(gross) - cents(feeOf(gross, percent))) });
  }
  return items;
}

async function claim(items: Item[], payoutId: unknown) {
  const ids = (t: string) => items.filter((i) => i.type === t).map((i) => i.id);
  const free = { payout_id: null };
  const [b, t] = await Promise.all([
    Booking.updateMany({ _id: { $in: ids("booking") }, ...free }, { $set: { payout_id: payoutId } }),
    EventTicketPurchase.updateMany({ _id: { $in: ids("ticket") }, ...free }, { $set: { payout_id: payoutId } }),
  ]);
  return b.modifiedCount + t.modifiedCount;
}

async function release(payoutId: unknown) {
  await Promise.all([
    Booking.updateMany({ payout_id: payoutId }, { $unset: { payout_id: "" } }),
    EventTicketPurchase.updateMany({ payout_id: payoutId }, { $unset: { payout_id: "" } }),
  ]);
}

export type PayoutRun = { business_id: string; status: "paid" | "failed" | "nothing" | "not_set_up" | "done"; amount?: number; error?: string };

/** One business's payout for this week. Safe to run again: a paid week is left alone, a failed one retried. */
export async function payBusiness(business: any, now: Date, start: Date): Promise<PayoutRun> {
  const id = String(business._id);
  const account = business.payouts?.stripe_account_id;
  if (!account || !business.payouts?.payouts_enabled) return { business_id: id, status: "not_set_up" };
  const week = mondayOf(now);
  const existing: any = await Payout.findOne({ business_id: id, week }).lean();
  if (existing?.status === "paid" || existing?.status === "pending") return { business_id: id, status: "done", amount: existing.amount };

  // The rate in force now: one lookup per business per run.
  const feePercent = await feePercentFor(id, now);
  const items = await dueItems(id, now, start, feePercent);
  if (!items.length) return { business_id: id, status: "nothing" };
  const gross = aud(items.reduce((n, i) => n + cents(i.gross), 0));
  const fee = aud(items.reduce((n, i) => n + cents(i.fee), 0));
  const amount = aud(cents(gross) - cents(fee));

  let payout: any;
  if (existing) {
    payout = await Payout.findOneAndUpdate(
      { _id: existing._id, status: "failed" },
      { $set: { status: "pending", gross, fee, amount, items, stripe_account_id: account, error: null } },
      { returnDocument: "after" },
    ).lean();
    if (!payout) return { business_id: id, status: "done" };
  } else {
    try {
      payout = (await Payout.create({ business_id: id, week, gross, fee, amount, items, stripe_account_id: account })).toObject();
    } catch (err: any) {
      if (err?.code === 11000) return { business_id: id, status: "done" };
      throw err;
    }
  }
  const claimed = await claim(items, payout._id);
  if (claimed !== items.length) {
    // Something else took some of them meanwhile: try again next run.
    await release(payout._id);
    await Payout.updateOne({ _id: payout._id }, { $set: { status: "failed", error: "Items changed while paying out" } });
    return { business_id: id, status: "failed", error: "Items changed while paying out" };
  }
  try {
    const transfer = await getStripe().transfers.create(
      {
        amount: cents(amount),
        currency: "aud",
        destination: account,
        transfer_group: `payout_${payout._id}`,
        description: `WHA payout for the week of ${week}`,
        metadata: { payout_id: String(payout._id), business_id: id, week },
      },
      { idempotencyKey: `payout-${payout._id}-${cents(amount)}` },
    );
    await Payout.updateOne({ _id: payout._id }, { $set: { status: "paid", transfer_id: transfer.id, paid_at: new Date() } });
    await notifyBusiness(
      id,
      {
        kind: "payout_sent",
        title: "Payout sent",
        body: `A$${amount.toFixed(2)} is on its way to your bank account (after WHA's ${feePercent}% fee).`,
        href: "/biz/earnings",
        related_id: String(payout._id),
        dedupe_key: `payout_sent:${payout._id}`,
      },
      ["owner", "admin"],
    );
    return { business_id: id, status: "paid", amount };
  } catch (err: any) {
    const error = String(err?.message ?? err).slice(0, 300);
    logger.error({ err, business: id, payout: String(payout._id) }, "Payout transfer failed");
    await release(payout._id);
    await Payout.updateOne({ _id: payout._id }, { $set: { status: "failed", error } });
    return { business_id: id, status: "failed", error };
  }
}

/** Every business with a payout account. */
export async function runPayouts(now = new Date()) {
  const start = payoutsStart();
  if (!start) return { enabled: false as const, reason: "PAYOUTS_START_DATE is not set" };
  if (!stripeConfigured()) return { enabled: false as const, reason: "Stripe is not configured" };
  const businesses = await Business.find({ "payouts.stripe_account_id": { $ne: null }, "payouts.payouts_enabled": true })
    .select("payouts business_name")
    .lean<any[]>();
  const results: PayoutRun[] = [];
  for (const b of businesses) {
    try {
      results.push(await payBusiness(b, now, start));
    } catch (err: any) {
      results.push({ business_id: String(b._id), status: "failed", error: String(err?.message ?? err).slice(0, 200) });
    }
  }
  return { enabled: true as const, week: mondayOf(now), results };
}

// ── The business's earnings screen ──────────────────────────────────────────

export async function earningsView(business: any, now = new Date()) {
  const id = String(business._id);
  const tz = auTimeZone(business.latitude, business.longitude) ?? TZ;
  const monday = mondayOf(now);
  const weekStart = dayStart(monday, TZ);
  const start = payoutsStart();
  const feePercent = await feePercentFor(id, now);
  const events = await Event.find({ user: id }).select("_id title").limit(2000).lean<any[]>();
  const titles = new Map(events.map((e) => [String(e._id), e.title]));
  const [bookings, sales, payouts] = await Promise.all([
    Booking.find({ business_id: id, payment: { $exists: true }, payment_status: { $in: ["paid", "partially_refunded", "refunded"] } })
      .sort({ created_at: -1 })
      .limit(500)
      .lean<any[]>(),
    EventTicketPurchase.find({ event: { $in: events.map((e) => e._id) }, status: { $ne: "refunded" } }).sort({ createdAt: -1 }).limit(500).lean<any[]>(),
    Payout.find({ business_id: id }).sort({ created_at: -1 }).limit(10).lean<any[]>(),
  ]);
  const services = new Map(
    (await Service.find({ _id: { $in: bookings.map((b) => b.service_id) } }).select("name title").lean<any[]>()).map((s) => [String(s._id), s.title || s.name]),
  );

  // This week's sales by day (when they were paid).
  const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  const byDay = new Map(days.map((d) => [d, 0]));
  const add = (at: Date, amount: number) => {
    if (at < weekStart) return;
    const d = localDate(at, tz);
    if (byDay.has(d)) byDay.set(d, aud(cents(byDay.get(d)!) + cents(amount)));
  };
  for (const b of bookings) add(new Date(b.created_at), b.payment?.pay_now ?? 0);
  for (const s of sales) add(new Date(s.createdAt), Number(s.ticketTotal) || 0);
  const today = localDate(now, tz);

  // Owed: paid and not yet in a payout (from the start date).
  let ready = 0;
  let later = 0;
  if (start) {
    const due = await dueItems(id, now, start, feePercent);
    ready = aud(due.reduce((n, i) => n + cents(i.net), 0));
    const upcoming = bookings.filter((b) => !b.payout_id && new Date(b.created_at) >= start && new Date(b.end_time) > now && b.payment_status !== "refunded");
    later = aud(upcoming.reduce((n, b) => n + cents(bookingKept(b)) - Math.round((cents(bookingKept(b)) * feePercent) / 100), 0));
  }

  type Tx = { title: string; sub: string; amount: number; tone: "in" | "out" | "payout"; at: string };
  const tx: Tx[] = [];
  for (const b of bookings.slice(0, 30)) {
    tx.push({ title: services.get(String(b.service_id)) ?? "Booking", sub: "Booking paid in the app", amount: b.payment?.pay_now ?? 0, tone: "in", at: new Date(b.created_at).toISOString() });
    const back = aud(cents(b.payment?.refunded_amount ?? 0) + (b.payment?.points_returned ?? 0));
    if (back > 0) tx.push({ title: services.get(String(b.service_id)) ?? "Booking", sub: "Refund", amount: -back, tone: "out", at: new Date(b.cancellation?.at ?? b.updated_at ?? b.created_at).toISOString() });
  }
  for (const s of sales.slice(0, 30)) {
    const n = (s.items ?? []).reduce((k: number, i: any) => k + (i.quantity || 0), 0);
    tx.push({ title: titles.get(String(s.event)) ?? "Tickets", sub: `${n} ticket${n === 1 ? "" : "s"}`, amount: Number(s.ticketTotal) || 0, tone: "in", at: new Date(s.createdAt).toISOString() });
  }
  for (const p of payouts.filter((x) => x.status === "paid")) {
    tx.push({ title: "Payout", sub: `Week of ${p.week}`, amount: -p.amount, tone: "payout", at: new Date(p.paid_at ?? p.created_at).toISOString() });
  }
  tx.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));

  return {
    payouts_set_up: !!(business.payouts?.stripe_account_id && business.payouts?.payouts_enabled),
    payouts_on: !!start,
    fee_percent: feePercent,
    note: feeNote(feePercent),
    week: {
      start: monday,
      total: aud(days.reduce((n, d) => n + cents(byDay.get(d)!), 0)),
      days: days.map((date) => ({ date, amount: byDay.get(date)! })),
      bookings_today: bookings.filter((b) => localDate(new Date(b.created_at), tz) === today).length,
    },
    next_payout: { date: addDays(monday, 7), amount: ready },
    pending: later,
    transactions: tx.slice(0, 20),
    payouts: payouts.map((p) => ({ id: String(p._id), week: p.week, amount: p.amount, gross: p.gross, fee: p.fee, status: p.status, paid_at: p.paid_at ? new Date(p.paid_at).toISOString() : null })),
  };
}
