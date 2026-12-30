import mongoose from "mongoose";
import Booking from "@/server/models/Booking.model";
import BookingCheckout from "@/server/models/BookingCheckout.model";
import { BookingLock } from "@/server/models/BookingLock.model";
import { Service } from "@/server/models/Service.model";
import Business from "@/server/models/Business.model";
import { Deal } from "@/server/models/DealSchema.model";
import { Redemption } from "@/server/models/CouponCodeRedemtion.model";
import { getStripe } from "./stripeClient";
import { ensureCustomer, sheetKeys } from "./stripeCustomer";
import { bookingPolicyFor } from "./bookingRules";
import { priceBooking } from "./bookingPricing";
import { earnPoints, holdPoints, pointsForPaid, pointsSummary, returnPoints, setSpend, voidEarned } from "./points";
import { bookingTerms } from "./bookingTerms";
import logger from "@/lib/logger";

// Paying for bookings in the app. Charges land in WHA's Stripe account and
// reach businesses in the weekly payout. A service chooses how customers pay:
// at the venue (the default, and the only way on the website), in the app,
// either, or a deposit in the app. A business that approves bookings gets a
// card hold, charged when it accepts. Deal codes are the business's discount;
// points are WHA's, so the business is paid its price after the deal.

export const DEFAULT_DEPOSIT_PERCENT = 20;
export const CHECKOUT_MINUTES = 20;
/** Card holds last 7 days at Stripe: requests older than this are expired first. */
export const HOLD_DAYS = 6;
const MIN_CHARGE_CENTS = 50;

const cents = (aud: number) => Math.round(aud * 100);
const aud = (c: number) => Math.round(c) / 100;
const exact = (code: string) => new RegExp(`^${code.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i");

export type PayMode = "venue" | "app" | "app_or_venue" | "deposit";

export function payOptions(service: any) {
  const mode: PayMode = ["app", "app_or_venue", "deposit"].includes(service?.payment_mode) ? service.payment_mode : "venue";
  const methods: ("card" | "venue")[] = mode === "venue" ? ["venue"] : mode === "app_or_venue" ? ["card", "venue"] : ["card"];
  const pct = Number(service?.deposit_percent);
  return { mode, methods, deposit_percent: mode === "deposit" ? (pct >= 1 && pct <= 100 ? pct : DEFAULT_DEPOSIT_PERCENT) : null };
}

/** Whether a booking of this service has to be paid in the app. */
export const mustPayInApp = (service: any) => {
  const m = payOptions(service).mode;
  return m === "app" || m === "deposit";
};

type Fail = { ok: false; status: number; code: string; message: string; field?: string };
const fail = (status: number, code: string, message: string, field?: string): Fail => ({ ok: false, status, code, message, field });

/** A claimed deal code the person can use on this business's booking. */
async function checkPromo(userId: string, businessId: string, raw: string) {
  const code = raw.trim();
  if (!/^[A-Za-z0-9-]{4,40}$/.test(code)) return fail(400, "PROMO_INVALID", "This code isn't valid. Check it and try again.", "promo_code");
  const claim: any = await Redemption.findOne({ uniqueKeys: exact(code), user: userId }).lean();
  if (!claim) return fail(409, "PROMO_INVALID", "This code isn't valid. Check it and try again.", "promo_code");
  const deal: any = await Deal.findById(claim.deal).lean();
  if (String(claim.business) !== String(businessId)) {
    const other: any = await Business.findById(claim.business).select("business_name").lean();
    return fail(409, "PROMO_OTHER_BUSINESS", `This code is for ${other?.business_name ?? "another business"}, not this booking.`, "promo_code");
  }
  if (claim.status === "verified") return fail(409, "PROMO_USED", "You've already used this code. Each deal works once per person.", "promo_code");
  if (!deal || (deal.valid_till && new Date(deal.valid_till) < new Date())) return fail(409, "PROMO_EXPIRED", "This deal has ended.", "promo_code");
  const pct = Number(deal.discount_percentage) || 0;
  if (!(pct > 0)) return fail(409, "PROMO_NOT_APPLICABLE", "This deal is redeemed at the counter, not online.", "promo_code");
  return { ok: true as const, code: claim.uniqueKeys[0] as string, redemption_id: claim._id, pct, title: deal.title as string };
}

export type CheckoutInput = {
  lock_id: string;
  service_id: string;
  start_time: string;
  items?: any[];
  employee_id?: string | null;
  method: "card" | "venue";
  use_points?: boolean;
  promo_code?: string | null;
  /** Cards and card wallets only: nothing that sends the customer to another page (the website widget). */
  card_only?: boolean;
  /** Extra labels for the Stripe payment, e.g. where the booking came from. */
  metadata?: Record<string, string>;
};

/** Price a held time and start paying for it. */
export async function startCheckout(person: { id: string; email?: string; name?: string }, input: CheckoutInput) {
  const start = new Date(input.start_time);
  start.setUTCMilliseconds(0);
  const lock: any = await BookingLock.findOne({
    _id: input.lock_id,
    user_id: person.id,
    service_id: input.service_id,
    start_time: start,
    expires_at: { $gt: new Date() },
  }).lean();
  if (!lock) return fail(410, "LOCK_EXPIRED", "That time is no longer held. Pick it again.", "lock_id");
  const service: any = await Service.findById(input.service_id).lean();
  if (!service || !service.is_active) return fail(404, "SERVICE_NOT_FOUND", "Service not found", "service_id");
  const gate = await bookingPolicyFor(String(service.business_id));
  if (!gate.ok) return fail(409, gate.code, gate.message);
  const opts = payOptions(service);
  if (!opts.methods.includes(input.method)) {
    return fail(409, "METHOD_NOT_ALLOWED", input.method === "venue" ? "This booking is paid in the app." : "This booking is paid at the venue.", "method");
  }
  const priced = await priceBooking(service, lock, { service_id: input.service_id, items: input.items, employee_id: input.employee_id }, start);
  const total = Number(priced.total_price) || 0;
  const business: any = await Business.findById(service.business_id).select("business_name booking_rules").lean();
  const request = business?.booking_rules?.auto_confirm === false;

  if (input.method === "venue") {
    return { ok: true as const, checkout: null, method: "venue" as const, request, amounts: { total, promo_discount: 0, deposit: false, pay_now: 0, points_used: 0, points_value: 0, amount_due: 0, due_at_venue: total }, payment: null };
  }

  // A new checkout for the same hold replaces the old one (freeing its points first).
  const old = await BookingCheckout.find({ lock_id: lock._id, status: "open" }).lean<any[]>();
  for (const o of old) await expireCheckout(o, "replaced");

  let promo: { code: string; redemption_id: any; discount: number } | null = null;
  if (input.promo_code) {
    const p = await checkPromo(person.id, String(service.business_id), input.promo_code);
    if (!p.ok) return p;
    promo = { code: p.code, redemption_id: p.redemption_id, discount: aud(cents(total) * p.pct / 100) };
  }
  const afterDeal = aud(cents(total) - cents(promo?.discount ?? 0));
  const payNow = opts.deposit_percent ? aud(cents(afterDeal) * opts.deposit_percent / 100) : afterDeal;
  const dueAtVenue = aud(cents(afterDeal) - cents(payNow));

  // Points: as many as the balance covers, keeping a card charge at Stripe's minimum.
  let pts = 0;
  if (input.use_points) {
    const { balance } = await pointsSummary(person.id);
    pts = Math.min(balance, cents(payNow));
    const left = cents(payNow) - pts;
    if (left > 0 && left < MIN_CHARGE_CENTS) pts = Math.max(0, cents(payNow) - MIN_CHARGE_CENTS);
  }
  const dueCents = cents(payNow) - pts;
  if (dueCents > 0 && dueCents < MIN_CHARGE_CENTS) return fail(409, "AMOUNT_TOO_SMALL", "This is too small to pay by card. Pay at the venue.");

  const checkoutId = new mongoose.Types.ObjectId();
  let pointsEntryId: string | null = null;
  if (pts > 0) {
    pointsEntryId = await holdPoints(person.id, pts, { title: `Used on ${service.title || service.name}`, sub: business?.business_name ?? null, source_type: "booking", source_id: String(checkoutId) });
    if (!pointsEntryId) return fail(409, "POINTS_CHANGED", "Your points balance changed. Try again.");
  }
  const expires = new Date(Date.now() + CHECKOUT_MINUTES * 60_000);
  let intent: any = null;
  try {
    if (dueCents > 0) {
      const customer = await ensureCustomer(person);
      intent = await getStripe().paymentIntents.create(
        {
          amount: dueCents,
          currency: "aud",
          customer,
          capture_method: request ? "manual" : "automatic",
          ...(input.card_only ? { payment_method_types: ["card"] } : { automatic_payment_methods: { enabled: true } }),
          description: `${service.title || service.name} at ${business?.business_name ?? "WHA"}`,
          metadata: { ...(input.metadata ?? {}), kind: "booking_checkout", checkout_id: String(checkoutId), user_id: person.id, business_id: String(service.business_id), service_id: String(service._id) },
        },
        { idempotencyKey: `booking-checkout-${checkoutId}` },
      );
    }
    await BookingCheckout.create({
      _id: checkoutId,
      user_id: person.id,
      lock_id: lock._id,
      service_id: service._id,
      business_id: String(service.business_id),
      start_time: start,
      method: dueCents > 0 ? "card" : "free",
      total,
      deposit: !!opts.deposit_percent,
      pay_now: payNow,
      due_at_venue: dueAtVenue,
      promo,
      points: pts,
      points_entry_id: pointsEntryId,
      amount_due: aud(dueCents),
      capture: request ? "manual" : "automatic",
      payment_intent_id: intent?.id ?? null,
      expires_at: expires,
    });
  } catch (err) {
    await setSpend(pointsEntryId, "released");
    if (intent?.id) await getStripe().paymentIntents.cancel(intent.id).catch(() => null);
    throw err;
  }
  // Keep the time held while they pay.
  await BookingLock.updateOne({ _id: lock._id, expires_at: { $lt: expires } }, { $set: { expires_at: expires } });

  return {
    ok: true as const,
    checkout: { id: String(checkoutId), expires_at: expires.toISOString() },
    method: dueCents > 0 ? ("card" as const) : ("free" as const),
    request,
    amounts: {
      total,
      promo_discount: promo?.discount ?? 0,
      deposit: !!opts.deposit_percent,
      pay_now: payNow,
      points_used: pts,
      points_value: aud(pts),
      amount_due: aud(dueCents),
      due_at_venue: dueAtVenue,
    },
    payment: intent ? { client_secret: intent.client_secret, payment_intent_id: intent.id, ...(await sheetKeys(intent.customer)) } : null,
  };
}

/**
 * For POST /api/bookings: check a checkout is paid (or held) for this hold.
 * Returns what to store on the booking, or a refusal.
 */
export async function verifyCheckout(checkoutId: unknown, userId: string, lockId: string) {
  if (typeof checkoutId !== "string" || !mongoose.isValidObjectId(checkoutId)) return fail(400, "CHECKOUT_INVALID", "checkout_id is not valid", "checkout_id");
  const co: any = await BookingCheckout.findOne({ _id: checkoutId, user_id: userId }).lean();
  if (!co || String(co.lock_id) !== String(lockId)) return fail(404, "CHECKOUT_NOT_FOUND", "Checkout not found", "checkout_id");
  if (co.status !== "open") return fail(409, "CHECKOUT_CLOSED", "This checkout has ended. Start again.", "checkout_id");
  let status: "paid" | "authorized" = "paid";
  if (co.payment_intent_id) {
    const pi = await getStripe().paymentIntents.retrieve(co.payment_intent_id);
    if (pi.status === "succeeded") status = "paid";
    else if (pi.status === "requires_capture") status = "authorized";
    else return fail(402, "PAYMENT_NOT_COMPLETED", "The payment hasn't gone through yet.");
  }
  return {
    ok: true as const,
    checkout: co,
    payment_status: status,
    payment: {
      checkout_id: co._id,
      method: co.method,
      pay_now: co.pay_now,
      amount_paid: co.amount_due,
      due_at_venue: co.due_at_venue,
      deposit: co.deposit,
      promo_code: co.promo?.code ?? null,
      promo_discount: co.promo?.discount ?? 0,
      points_used: co.points,
      points_entry_id: co.points_entry_id,
    },
  };
}

/** After the booking is saved: use the deal, spend the points, and (paid) earn points. */
export async function afterPaidBooking(booking: any, checkout: any): Promise<void> {
  try {
    if (checkout.promo?.redemption_id) {
      await Redemption.updateOne({ _id: checkout.promo.redemption_id, status: "pending" }, { $set: { status: "verified", verifiedAt: new Date() } });
    }
    if (booking.payment_status === "paid") {
      await setSpend(checkout.points_entry_id, "spent", checkout.payment_intent_id);
      await earnForBooking(booking);
    }
  } catch (err) {
    logger.error({ err, booking: String(booking._id) }, "Failed to settle a paid booking's deal and points");
  }
}

async function earnForBooking(b: any) {
  const service: any = await Service.findById(b.service_id).select("name title").lean();
  const business: any = await Business.findById(b.business_id).select("business_name").lean();
  // On what they paid for the booking itself (points used aren't paid).
  await earnPoints(String(b.user_id), {
    pts: pointsForPaid(Number(b.payment?.amount_paid) || 0),
    title: service?.title || service?.name || "Booking",
    sub: business?.business_name ?? null,
    source_type: "booking",
    source_id: String(b._id),
    lands_at: new Date(b.end_time),
  });
}

/** A checkout that didn't become a booking: cancel or refund, and give the points back. Never throws. */
export async function expireCheckout(co: any, why: string): Promise<boolean> {
  try {
    const res = await BookingCheckout.updateOne({ _id: co._id, status: "open" }, { $set: { status: "expired" } });
    if (!res.modifiedCount) return false;
    if (co.payment_intent_id) {
      const stripe = getStripe();
      const pi = await stripe.paymentIntents.retrieve(co.payment_intent_id);
      if (pi.status === "succeeded") {
        await stripe.refunds.create({ payment_intent: pi.id, metadata: { checkout_id: String(co._id), reason: why } }, { idempotencyKey: `checkout-refund-${co._id}` });
      } else if (pi.status !== "canceled") {
        await stripe.paymentIntents.cancel(pi.id);
      }
    }
    await setSpend(co.points_entry_id, "released");
    return true;
  } catch (err) {
    logger.error({ err, checkout: String(co._id), why }, "Failed to close a checkout");
    return false;
  }
}

/** Scheduled: checkouts past their time. */
export async function expireCheckouts(now: Date): Promise<number> {
  const stale = await BookingCheckout.find({ status: "open", expires_at: { $lte: now } }).limit(200).lean<any[]>();
  let n = 0;
  for (const co of stale) if (await expireCheckout(co, "expired")) n++;
  return n;
}

/** A request accepted: charge the card hold. */
export async function captureBooking(bookingId: unknown): Promise<{ ok: true } | Fail> {
  const b: any = await Booking.findById(bookingId).lean();
  if (!b || b.payment_status !== "authorized" || !b.payment_intent_id) return { ok: true };
  try {
    await getStripe().paymentIntents.capture(b.payment_intent_id);
  } catch (err: any) {
    logger.error({ err, booking: String(b._id) }, "Failed to charge a booking request");
    return fail(402, "PAYMENT_FAILED", "We couldn't charge the customer's card. Decline the request or ask them to book again.");
  }
  const after = await Booking.findOneAndUpdate({ _id: b._id, payment_status: "authorized" }, { $set: { payment_status: "paid" } }, { returnDocument: "after" }).lean<any>();
  if (after) {
    await setSpend(after.payment?.points_entry_id, "spent", after.payment_intent_id);
    await earnForBooking(after);
  }
  return { ok: true };
}

/**
 * Money after a cancellation, decline or no-show: keep `keepPercent` of the
 * price and give back the rest (card refund and points). A card hold is just
 * released. Safe to call twice. Never throws: a failed refund is recorded on
 * the booking (payment.refund_error).
 */
export async function settleCancelled(bookingId: unknown, keepPercent: number): Promise<{ refunded: number; points_returned: number }> {
  const none = { refunded: 0, points_returned: 0 };
  const b: any = await Booking.findById(bookingId).lean();
  if (!b?.payment || !["paid", "authorized"].includes(b.payment_status)) {
    if (b) await voidEarned("booking", String(b._id));
    return none;
  }
  const keep = Math.min(100, Math.max(0, keepPercent));
  try {
    // Claim it so two calls can't both refund.
    const claimed = await Booking.updateOne(
      { _id: b._id, payment_status: b.payment_status, "payment.settled_at": null },
      {
        $set: {
          "payment.settled_at": new Date(),
          payment_status: b.payment_status === "authorized" ? "unpaid" : keep === 100 ? "paid" : keep === 0 ? "refunded" : "partially_refunded",
        },
      },
    );
    if (!claimed.modifiedCount) return none;
    await voidEarned("booking", String(b._id));
    if (b.payment_status === "authorized") {
      if (b.payment_intent_id) await getStripe().paymentIntents.cancel(b.payment_intent_id).catch((err: any) => {
        logger.error({ err, booking: String(b._id) }, "Failed to release a card hold");
      });
      await setSpend(b.payment.points_entry_id, "released");
      await restorePromo(b);
      return none;
    }
    const refundCents = Math.floor(cents(b.payment.amount_paid || 0) * (100 - keep) / 100);
    const backPts = Math.floor((b.payment.points_used || 0) * (100 - keep) / 100);
    if (refundCents > 0 && b.payment_intent_id) {
      await getStripe().refunds.create(
        { payment_intent: b.payment_intent_id, amount: refundCents, metadata: { booking_id: String(b._id), kept_percent: String(keep) } },
        { idempotencyKey: `booking-refund-${b._id}` },
      );
    }
    if (backPts > 0) await returnPoints(String(b.user_id), backPts, String(b._id), "booking refund");
    if (keep === 0) await restorePromo(b);
    await Booking.updateOne({ _id: b._id }, { $set: { "payment.refunded_amount": aud(refundCents), "payment.points_returned": backPts } });
    return { refunded: aud(refundCents), points_returned: backPts };
  } catch (err: any) {
    logger.error({ err, booking: String(b._id) }, "Failed to refund a booking");
    await Booking.updateOne({ _id: b._id }, { $set: { "payment.refund_error": String(err?.message ?? err).slice(0, 300) } });
    return none;
  }
}

async function restorePromo(b: any) {
  if (!b.payment?.promo_code) return;
  await Redemption.updateOne({ uniqueKeys: b.payment.promo_code, user: b.user_id, status: "verified" }, { $set: { status: "pending" }, $unset: { verifiedAt: "" } });
}

/** What the customer keeps paying when they cancel on the website (which doesn't check the terms). */
export async function websiteCancelKeepPercent(b: any): Promise<number> {
  const [service, business]: any[] = await Promise.all([
    Service.findById(b.service_id).select("cancellation_policy").lean(),
    Business.findById(b.business_id).select("verification cancellation_policy").lean(),
  ]);
  const terms = bookingTerms(business, service);
  if (terms.mode === "none") return 100;
  if (b.status === "pending") return 0;
  const late = new Date(b.start_time).getTime() - Date.now() < terms.free_until_hours * 3_600_000;
  return late ? (terms.mode === "fee" ? terms.late_fee_percent : 100) : 0;
}

const LIVE_AFTER_ACCEPT = ["confirmed", "rescheduled", "arrived", "completed"];

/** Before a status change on the website: a card hold must be charged when a request goes ahead. */
export async function captureBeforeStatus(b: any, newStatus: string): Promise<{ ok: true } | Fail> {
  if (b?.payment_status !== "authorized" || !LIVE_AFTER_ACCEPT.includes(newStatus)) return { ok: true };
  return captureBooking(b._id);
}

/** After a status change on the website: refund what a cancellation, no-show or refund gives back. Never throws. */
export async function settleAfterStatus(bookingId: unknown, newStatus: string, by: "business" | "customer"): Promise<void> {
  try {
    if (!["cancelled", "no_show", "refunded"].includes(newStatus)) return;
    const b: any = await Booking.findById(bookingId).lean();
    if (!b?.payment) return;
    let keep = 0;
    if (newStatus === "no_show") {
      const [service, business]: any[] = await Promise.all([
        Service.findById(b.service_id).select("cancellation_policy").lean(),
        Business.findById(b.business_id).select("verification cancellation_policy").lean(),
      ]);
      keep = bookingTerms(business, service).no_show_fee_percent;
    } else if (newStatus === "cancelled" && by === "customer") {
      keep = await websiteCancelKeepPercent({ ...b, status: b.cancellation?.prior_status ?? "confirmed" });
    }
    await settleCancelled(b._id, keep);
  } catch (err) {
    logger.error({ err, bookingId }, "Failed to settle a booking's money after a status change");
  }
}

/**
 * A service's payment settings from a dashboard request (the app sends them;
 * the website doesn't): { payment_mode?, deposit_percent? }.
 */
export function paymentSettingsFrom(body: any): { ok: true; set: Record<string, unknown> } | { ok: false; error: string } {
  const set: Record<string, unknown> = {};
  if (body?.payment_mode !== undefined) {
    if (!["venue", "app", "app_or_venue", "deposit"].includes(body.payment_mode)) {
      return { ok: false, error: 'payment_mode must be "venue", "app", "app_or_venue" or "deposit"' };
    }
    set.payment_mode = body.payment_mode;
  }
  if (body?.deposit_percent !== undefined) {
    const n = body.deposit_percent;
    if (!(Number.isInteger(n) && n >= 1 && n <= 100)) return { ok: false, error: "deposit_percent must be a whole number from 1 to 100" };
    set.deposit_percent = n;
  }
  return { ok: true, set };
}
