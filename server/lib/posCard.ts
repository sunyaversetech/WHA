import mongoose from "mongoose";
import Stripe from "stripe";
import PosCardPayment from "@/server/models/PosCardPayment.model";
import PosOrder from "@/server/models/PosOrder.model";
import PosReader from "@/server/models/PosReader.model";
import type { MemberRole } from "@/server/models/BusinessMember.model";
import { readerFee } from "@/lib/pos/readerFee";
import type { AuthUser } from "./authUser";
import { businessTz } from "./bizBookings";
import { getStripe } from "./stripeClient";
import { bad, fail, isId, type PosFail } from "./posCommon";
import { bookingChanged, claimBooking, findSale, insertOrder, orderFields, orderView, priceSale, releaseBooking, saleKey, sendCardRefund, takeStock } from "./pos";
import { isUnclear, onAccount, refundOnCard, stripeSays, stripeTestMode } from "./posStripe";
import logger from "@/lib/logger";

// Card payments on a reader at the register. The order of things matters:
//
// 1. The whole sale is checked, priced and saved, holding its booking.
// 2. The reader asks for the card. Stripe captures the money straight away.
// 3. The sale is recorded from what was saved in step 1.
//
// Step 3 happens whoever finds out first: the register asking (refresh), the
// next time the register opens (settleOpen), or Stripe's webhook. Whether a
// card was charged is always read from Stripe, never assumed.

const STALE_MS = 15 * 60_000;

type Result = { ok: true; payment: CardPaymentView } | PosFail;

export type CardPaymentView = {
  id: string;
  /** waiting: on the reader now. failed: not paid yet, and can be tried again. */
  status: "waiting" | "failed" | "paid" | "cancelled";
  message: string | null;
  amount_cents: number;
  reader_label: string;
  test_mode: boolean;
  order: ReturnType<typeof orderView> | null;
};

const viewOf = (business: any, doc: any, status: CardPaymentView["status"], message: string | null = null, order: any = null): CardPaymentView => ({
  id: String(doc._id),
  status,
  message,
  amount_cents: doc.amount_cents,
  reader_label: doc.reader_label,
  test_mode: stripeTestMode(),
  order: order ? orderView(order, businessTz(business)) : null,
});

const find = (businessId: string, id: string) => (isId(id) ? PosCardPayment.findOne({ _id: id, business_id: businessId }).lean<any>() : Promise.resolve(null));
const notFound = fail(404, "PAYMENT_NOT_FOUND", "Card payment not found");
const processing = fail(409, "PAYMENT_PROCESSING", "The card is being charged right now. Wait for the result.");

const close = (doc: any, status: "paid" | "cancelled" | "refunded") => PosCardPayment.updateOne({ _id: doc._id, status: "open" }, { $set: { status }, $unset: { open: "" } });

/** No card was charged, and none can be any more: let go of the sale. */
async function letGo(doc: any) {
  // Only whoever closes it frees the booking, and only an unpaid payment gets here.
  if ((await close(doc, "cancelled")).modifiedCount) await releaseBooking(doc.order.booking_id, doc.order_id);
}

/** The card was charged: record the sale. Safe to run many times, or twice at once. */
async function recordPaid(doc: any, pi: Stripe.PaymentIntent): Promise<any | null> {
  const charge = typeof pi.latest_charge === "object" ? pi.latest_charge : null;
  const card = charge?.payment_method_details?.card_present;
  const stripe = {
    account_id: doc.stripe_account_id,
    payment_intent_id: pi.id,
    fee_cents: doc.fee_cents,
    brand: card?.brand ?? undefined,
    last4: card?.last4 ?? undefined,
    app_name: card?.receipt?.application_preferred_name ?? undefined,
    aid: card?.receipt?.dedicated_file_name ?? undefined,
    auth_code: (card?.receipt as { authorization_code?: string | null } | null | undefined)?.authorization_code ?? undefined,
  };
  let order: any = await PosOrder.findById(doc.order_id).lean();
  if (!order) {
    try {
      order = await insertOrder({ ...doc.order, payments: doc.order.payments.map((p: any) => (p.method === "reader_card" ? { ...p, stripe } : p)) });
    } catch (err: any) {
      if (err?.code !== 11000) throw err;
      order = await PosOrder.findById(doc.order_id).lean();
      if (!order) {
        // The same sale was already recorded some other way: give the money back.
        const back = await refundOnCard(doc.stripe_account_id, pi.id, doc.amount_cents, `double-${doc._id}`);
        if (back.state !== "done") throw new Error(`Could not refund a card payment for a sale already recorded: ${doc._id}`);
        logger.error({ payment: String(doc._id) }, "Refunded a reader payment: its sale was already recorded");
        await close(doc, "refunded");
        return null;
      }
    }
  }
  await takeStock(order);
  await close(doc, "paid");
  return order;
}

/** Where a payment is up to, from Stripe; records the sale when it has been paid. */
export async function refreshPayment(business: any, doc: any): Promise<CardPaymentView> {
  if (doc.status === "paid") return viewOf(business, doc, "paid", null, await PosOrder.findById(doc.order_id).lean());
  if (doc.status === "refunded") return viewOf(business, doc, "cancelled", "This sale was already recorded, so the card was refunded.");
  if (doc.status === "cancelled") return viewOf(business, doc, "cancelled");
  // Not sent to Stripe yet: about to be, or the server stopped before it was.
  if (!doc.payment_intent_id) {
    if (Date.now() - new Date(doc.created_at).getTime() < 60_000) return viewOf(business, doc, "waiting");
    await letGo(doc);
    return viewOf(business, doc, "cancelled");
  }
  const stripe = getStripe();
  const on = onAccount(doc.stripe_account_id);
  const pi = await stripe.paymentIntents.retrieve(doc.payment_intent_id, { expand: ["latest_charge"] }, on);
  if (pi.status === "succeeded") {
    const order = await recordPaid(doc, pi);
    return order ? viewOf(business, doc, "paid", null, order) : viewOf(business, doc, "cancelled", "This sale was already recorded, so the card was refunded.");
  }
  if (pi.status === "canceled") {
    await letGo(doc);
    return viewOf(business, doc, "cancelled");
  }
  if (pi.status !== "requires_payment_method") return viewOf(business, doc, "waiting");

  let reader: Stripe.Terminal.Reader | Stripe.Terminal.DeletedReader;
  try {
    reader = await stripe.terminal.readers.retrieve(doc.stripe_reader_id, {}, on);
  } catch (err) {
    if (isUnclear(err)) throw err;
    return viewOf(business, doc, "failed", stripeSays(err));
  }
  const action = "action" in reader ? reader.action : null;
  const about = action?.process_payment_intent?.payment_intent;
  const mine = (typeof about === "string" ? about : about?.id) === pi.id;
  if (mine && action?.status === "in_progress") return viewOf(business, doc, "waiting");
  // It may have been paid between the two questions above.
  if (mine && action?.status === "succeeded") return viewOf(business, doc, "waiting");
  const why = (mine && action?.failure_message) || pi.last_payment_error?.message || "The reader stopped waiting for a card.";
  return viewOf(business, doc, "failed", why);
}

/** Send the payment to its reader. Null when it's there (or may be). */
async function sendToReader(doc: any): Promise<unknown | null> {
  try {
    await getStripe().terminal.readers.processPaymentIntent(
      doc.stripe_reader_id,
      { payment_intent: doc.payment_intent_id, process_config: { enable_customer_cancellation: true } },
      onAccount(doc.stripe_account_id),
    );
    return null;
  } catch (err) {
    // No clear answer: the reader may be asking for the card, so keep watching it.
    if (isUnclear(err)) return null;
    return err;
  }
}

/** Stop a payment for good, unless the card has been or is being charged. */
async function stop(business: any, doc: any): Promise<Result> {
  if (doc.status !== "open") return { ok: true, payment: await refreshPayment(business, doc) };
  if (!doc.payment_intent_id) {
    if (Date.now() - new Date(doc.created_at).getTime() < 60_000) return processing;
    await letGo(doc);
    return { ok: true, payment: viewOf(business, doc, "cancelled") };
  }
  const stripe = getStripe();
  const on = onAccount(doc.stripe_account_id);
  try {
    await stripe.terminal.readers.cancelAction(doc.stripe_reader_id, {}, on);
  } catch (err) {
    if (err instanceof Stripe.errors.StripeError && err.code === "terminal_reader_busy") return processing;
    // Offline or gone: cancelling the payment itself, next, is what protects the customer.
  }
  try {
    await stripe.paymentIntents.cancel(doc.payment_intent_id, {}, on);
  } catch (err) {
    if (isUnclear(err)) return fail(502, "STRIPE_UNREACHABLE", stripeSays(err));
    // Already paid, or being paid.
    const now = await refreshPayment(business, doc);
    return now.status === "waiting" || now.status === "failed" ? processing : { ok: true, payment: now };
  }
  await letGo(doc);
  return { ok: true, payment: viewOf(business, doc, "cancelled") };
}

/**
 * Start a card payment: { reader_id, sale }. `sale` is what createSale takes,
 * with one payment { method: "reader_card", amount_cents } for what the reader
 * charges. Cash and other cards in the sale have been taken already.
 */
export async function startPayment(business: any, role: MemberRole, person: AuthUser, body: any): Promise<Result> {
  if (!body || typeof body !== "object") return bad("body", "Send a JSON body");
  const key = saleKey(body.sale);
  if (!key) return bad("sale", "idempotency_key is required");
  const businessId = String(business._id);
  await PosCardPayment.init(); // the unique indexes hold the reader and the sale
  const account = business.payouts?.stripe_account_id;
  if (!account || !business.payouts?.charges_enabled) return fail(409, "CARDS_NOT_SET_UP", "Finish setting up payouts with Stripe before taking card payments.");
  const reader = isId(body.reader_id) ? await PosReader.findOne({ _id: body.reader_id, business_id: businessId, is_active: true, stripe_account_id: account }).lean<any>() : null;
  if (!reader) return fail(404, "READER_NOT_FOUND", "Card reader not found", "reader_id");

  // Pressed twice: the payment that's already open.
  const mine = () => PosCardPayment.findOne({ business_id: businessId, sale_key: key, open: true }).lean<any>();
  const open = await mine();
  if (open) return { ok: true, payment: await refreshPayment(business, open) };
  if (await findSale(businessId, key)) return fail(409, "SALE_RECORDED", "This sale has already been recorded.");

  const priced = await priceSale(business, role, body.sale, true);
  if (!priced.ok) return priced;
  const pay = priced.sale.payments.find((p) => p.method === "reader_card");
  if (!pay) return bad("payments", "Say how much to charge on the reader");
  const orderId = new mongoose.Types.ObjectId();
  const fields = {
    business_id: businessId,
    stripe_account_id: account,
    stripe_reader_id: reader.stripe_reader_id,
    reader_label: reader.label,
    sale_key: key,
    amount_cents: pay.amount_cents,
    fee_cents: readerFee(pay.amount_cents),
    order_id: orderId,
    order: orderFields(business, person, orderId, priced.sale),
    open: true,
  };
  let doc: any;
  for (let attempt = 0; !doc; attempt++) {
    try {
      doc = (await PosCardPayment.create(fields)).toObject();
    } catch (err: any) {
      if (err?.code !== 11000) throw err;
      const same = await mine();
      if (same) return { ok: true, payment: await refreshPayment(business, same) };
      // Another sale has the reader. If that one is really over, carry on.
      const other = await PosCardPayment.findOne({ stripe_reader_id: reader.stripe_reader_id, open: true }).lean<any>();
      if (attempt || (other && ["waiting", "failed"].includes((await refreshPayment(business, other)).status))) {
        return fail(409, "READER_IN_USE", `${reader.label} is being used for another sale. Finish or cancel that one first.`, "reader_id");
      }
    }
  }
  if (!(await claimBooking(businessId, priced.sale.booking, orderId))) {
    await close(doc, "cancelled");
    return bookingChanged;
  }
  try {
    const pi = await getStripe().paymentIntents.create(
      {
        amount: pay.amount_cents,
        currency: "aud",
        payment_method_types: ["card_present"],
        capture_method: "automatic",
        application_fee_amount: doc.fee_cents,
        description: `Sale at ${business.business_name}`,
        metadata: { pos_payment_id: String(doc._id), business_id: businessId },
      },
      onAccount(account, `pos-pay-${doc._id}`),
    );
    doc.payment_intent_id = pi.id;
    // Only if it's still ours: a very slow Stripe answer may have had it let go.
    const saved = await PosCardPayment.updateOne({ _id: doc._id, status: "open" }, { $set: { payment_intent_id: pi.id } });
    if (!saved.matchedCount) return fail(409, "PAYMENT_TIMED_OUT", "That took too long, and no card was charged. Try again.");
  } catch (err) {
    // Without its id saved it can never be sent to a reader, so nothing can be charged.
    await letGo(doc);
    return fail(502, "STRIPE_ERROR", stripeSays(err));
  }
  const problem = await sendToReader(doc);
  if (problem) {
    const stopped = await stop(business, doc);
    if (stopped.ok && stopped.payment.status === "paid") return stopped;
    return fail(409, "READER_PROBLEM", stripeSays(problem));
  }
  return { ok: true, payment: viewOf(business, doc, "waiting") };
}

export async function getPayment(business: any, id: string): Promise<Result> {
  const doc = await find(String(business._id), id);
  return doc ? { ok: true, payment: await refreshPayment(business, doc) } : notFound;
}

export async function cancelPayment(business: any, id: string): Promise<Result> {
  const doc = await find(String(business._id), id);
  return doc ? stop(business, doc) : notFound;
}

/** Ask for the card again, after a decline or a problem with the reader. The same payment, so never two charges. */
export async function retryPayment(business: any, id: string): Promise<Result> {
  const doc = await find(String(business._id), id);
  if (!doc) return notFound;
  const now = await refreshPayment(business, doc);
  if (now.status !== "failed") return { ok: true, payment: now };
  const problem = await sendToReader(doc);
  if (!problem) return { ok: true, payment: viewOf(business, doc, "waiting") };
  if (problem instanceof Stripe.errors.StripeError && problem.code === "intent_invalid_state") return { ok: true, payment: await refreshPayment(business, doc) };
  return { ok: true, payment: viewOf(business, doc, "failed", stripeSays(problem)) };
}

/** Practice mode only: tap a pretend card on a simulated reader. */
export async function tapTestCard(business: any, id: string, body: any): Promise<Result> {
  if (!stripeTestMode()) return fail(404, "NOT_FOUND", "Not found");
  const doc = await find(String(business._id), id);
  if (!doc) return notFound;
  try {
    await getStripe().testHelpers.terminal.readers.presentPaymentMethod(
      doc.stripe_reader_id,
      body?.decline === true ? { type: "card_present", card_present: { number: "4000000000000002" } } : {},
      onAccount(doc.stripe_account_id),
    );
  } catch (err) {
    return fail(409, "STRIPE_ERROR", stripeSays(err));
  }
  return { ok: true, payment: await refreshPayment(business, doc) };
}

/**
 * Payments left open when a register was closed: record the paid ones, drop
 * the ones nobody came back to, and return the rest. Also finishes refunds
 * that Stripe hadn't confirmed. A problem with one never stops the others.
 */
export async function settleOpen(business: any, now = new Date()): Promise<CardPaymentView[]> {
  const business_id = String(business._id);
  const [docs, refunding] = await Promise.all([
    PosCardPayment.find({ business_id, status: "open" }).sort({ created_at: 1 }).limit(20).lean<any[]>(),
    PosOrder.find({ business_id, "refunds.stripe_status": "pending" }).limit(20).lean<any[]>(),
  ]);
  const left: CardPaymentView[] = [];
  for (const doc of docs) {
    try {
      let view = await refreshPayment(business, doc);
      const open = () => view.status === "waiting" || view.status === "failed";
      if (open() && now.getTime() - new Date(doc.created_at).getTime() > STALE_MS) {
        const stopped = await stop(business, doc);
        if (stopped.ok) view = stopped.payment;
      }
      if (open()) left.push(view);
    } catch (err) {
      logger.error({ err, payment: String(doc._id) }, "Could not check an open reader payment");
    }
  }
  for (const o of refunding) {
    for (const r of o.refunds.filter((x: any) => x.stripe_status === "pending")) {
      await sendCardRefund(o, r.key).catch((err) => logger.error({ err, order: String(o._id) }, "Could not finish a card refund"));
    }
  }
  return left;
}

/** A payment on a business's own Stripe account succeeded (webhook). Throws so Stripe tries again. */
export async function readerPaymentSucceeded(pi: Stripe.PaymentIntent, findBusiness: (id: string) => Promise<any>): Promise<void> {
  const id = pi.metadata?.pos_payment_id;
  const doc = id && isId(id) ? await PosCardPayment.findOne({ _id: id, payment_intent_id: pi.id }).lean<any>() : null;
  if (!doc || doc.status !== "open") return;
  await refreshPayment(await findBusiness(doc.business_id), doc);
}
