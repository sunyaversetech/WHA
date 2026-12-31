import { randomBytes } from "crypto";
import mongoose from "mongoose";
import type Stripe from "stripe";
import logger from "@/lib/logger";
import DisputeCase, { type DisputeSubject } from "@/server/models/DisputeCase.model";
import Booking from "@/server/models/Booking.model";
import { EventTicketPurchase } from "@/server/models/EventTicketPurchase.model";
import Business from "@/server/models/Business.model";
import User from "@/server/models/Auth.model";
import Event from "@/server/models/Event.model";
import { Service } from "@/server/models/Service.model";
import { bookingRef } from "./bookingTerms";
import { settleCancelled } from "./bookingMoney";
import { refundOrder } from "./eventOrganiser";
import { notifyAdmins } from "./adminNotify";
import { notifyBusiness, notifyUser } from "./notify";

// Refund requests and card chargebacks ("Refunds & disputes" in the admin
// console). Refunds are only ever made by the functions bookings and ticket
// orders already use (settleCancelled, refundOrder). Where neither covers a
// case, the decision is recorded and the admin is told to make the refund in
// Stripe.

export const REASON_MIN = 10;
export const REASON_MAX = 1000;
export const MESSAGE_MAX = 1000;

export const isOid = (v: unknown): v is string => typeof v === "string" && /^[a-f0-9]{24}$/i.test(v);
const money = (v: unknown) => Math.round((Number(v) || 0) * 100) / 100;
const iso = (d: unknown) => (d ? new Date(d as string | Date).toISOString() : null);
export const audText = (v: number) => `A$${money(v).toFixed(2)}`;
export const displayName = (u: any) => u?.name || [u?.first_name, u?.last_name].filter(Boolean).join(" ") || null;

const CASE_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

/** "CASE-" and six characters that are easy to read out. */
export function newCaseNumber(): string {
  const bytes = randomBytes(6);
  let out = "";
  for (let i = 0; i < 6; i++) out += CASE_CHARS[bytes[i] % CASE_CHARS.length];
  return `CASE-${out}`;
}

const isDuplicate = (err: any) => err?.code === 11000;

/** Create a case, trying a new case number if one is already taken. */
async function createCase(fields: Record<string, unknown>) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await DisputeCase.create({ ...fields, case_number: newCaseNumber() });
    } catch (err: any) {
      const numberTaken = isDuplicate(err) && String(err?.message ?? "").includes("case_number");
      if (!numberTaken || attempt >= 4) throw err;
    }
  }
}

// ── The booking or order a case is about ───────────────────────────────────

export type SubjectFacts =
  | {
      type: "booking";
      id: string;
      ref: string;
      title: string;
      when: string | null;
      status: string;
      payment_status: string;
      price: number;
      paid_in_app: boolean;
      amount_paid: number;
      due_at_venue: number;
      points_used: number;
      refunded: number;
      points_returned: number;
      refund_error: string | null;
      settled_at: string | null;
      cancelled_by: string | null;
      cancel_fee: number;
      paid_out: boolean;
      payment_intent_id: string | null;
      created_at: string | null;
    }
  | {
      type: "ticket";
      id: string;
      ref: string;
      title: string;
      when: string | null;
      status: string;
      tickets: number;
      checked_in: number;
      total: number;
      ticket_total: number;
      fees: number;
      points_used: number;
      refunded: number;
      refund_error: string | null;
      paid_out: boolean;
      payment_intent_id: string | null;
      created_at: string | null;
    };

async function loadSubject(type: DisputeSubject | null, id: string | null): Promise<any | null> {
  if (!type || !isOid(id)) return null;
  return type === "booking" ? Booking.findById(id).lean<any>() : EventTicketPurchase.findById(id).lean<any>();
}

/** What is recorded about the booking or order. Null when it no longer exists. */
export async function subjectFacts(type: DisputeSubject | null, id: string | null): Promise<SubjectFacts | null> {
  const doc = await loadSubject(type, id);
  if (!doc) return null;
  if (type === "booking") {
    const svc: any = doc.service_id ? await Service.findById(doc.service_id).select("title name").lean() : null;
    const p = doc.payment ?? null;
    return {
      type: "booking",
      id: String(doc._id),
      ref: bookingRef(doc._id),
      title: svc?.title || svc?.name || "Booking",
      when: iso(doc.start_time),
      status: doc.status,
      payment_status: doc.payment_status,
      price: money(doc.total_price),
      paid_in_app: !!p && p.method === "card",
      amount_paid: money(p?.amount_paid),
      due_at_venue: money(p?.due_at_venue),
      points_used: Number(p?.points_used) || 0,
      refunded: money(p?.refunded_amount),
      points_returned: Number(p?.points_returned) || 0,
      refund_error: p?.refund_error ?? null,
      settled_at: iso(p?.settled_at),
      cancelled_by: doc.cancellation?.by ?? null,
      cancel_fee: money(doc.cancellation?.fee_amount),
      paid_out: !!doc.payout_id,
      payment_intent_id: doc.payment_intent_id ?? null,
      created_at: iso(doc.created_at),
    };
  }
  const ev: any = doc.event ? await Event.findById(doc.event).select("title date").lean() : null;
  return {
    type: "ticket",
    id: String(doc._id),
    ref: doc.invoiceNumber,
    title: ev?.title || "Event tickets",
    when: iso(ev?.date),
    status: doc.status,
    tickets: (doc.items ?? []).reduce((n: number, i: any) => n + (Number(i.quantity) || 0), 0),
    checked_in: doc.verifiedKeys?.length ?? 0,
    total: money(doc.totalAmount),
    ticket_total: money(doc.ticketTotal),
    fees: money((Number(doc.serviceFee) || 0) + (Number(doc.surcharge) || 0)),
    points_used: Number(doc.points_used) || 0,
    refunded: money(doc.refund_amount),
    refund_error: doc.refund_error ?? null,
    paid_out: !!doc.payout_id,
    payment_intent_id: doc.paymentIntentId ?? null,
    created_at: iso(doc.createdAt),
  };
}

// ── What a refund decision can do here ─────────────────────────────────────

export type RefundPlan =
  /** The existing refund function can do it. */
  | { auto: true; via: "settleCancelled" | "refundOrder"; partial: boolean; paid: number }
  /** Nothing here can safely do it: the decision is recorded only. */
  | { auto: false; why: string };

/**
 * Whether a full or partial refund for this booking or order can be made by
 * the refund functions that already exist. Bookings: settleCancelled, which
 * refunds a share of what was paid in the app, once. Ticket orders:
 * refundOrder, which refunds the whole order.
 */
export function refundPlan(facts: SubjectFacts | null): { full: RefundPlan; partial: RefundPlan } {
  const manual = (why: string): { full: RefundPlan; partial: RefundPlan } => ({ full: { auto: false, why }, partial: { auto: false, why } });
  if (!facts) return manual("The booking or order for this case can’t be found, so no refund can be made from here.");

  if (facts.type === "booking") {
    if (!facts.paid_in_app) {
      return manual(
        facts.payment_intent_id
          ? "This booking was paid through an older checkout that the refund tool doesn’t cover. Make the refund from the Stripe dashboard."
          : "This booking was not paid through WHA (pay at the venue), so WHA holds no money to send back. Any refund is made by the business.",
      );
    }
    if (facts.settled_at) {
      return manual(
        `The money for this booking was already settled when it was cancelled or marked a no-show (${audText(facts.refunded)} sent back). Anything more has to be refunded from the Stripe dashboard.`,
      );
    }
    if (facts.payment_status !== "paid") {
      return manual("The card for this booking has not been charged (it is held, unpaid or already refunded), so there is nothing to refund from here.");
    }
    if (facts.amount_paid <= 0 && facts.points_used <= 0) return manual("Nothing was paid for this booking.");
    const plan: RefundPlan = { auto: true, via: "settleCancelled", partial: true, paid: facts.amount_paid };
    return { full: plan, partial: plan };
  }

  if (facts.status === "refunded") return manual("This order has already been refunded in full.");
  if (facts.total <= 0) return manual("This order was free, so there is nothing to refund.");
  return {
    full: { auto: true, via: "refundOrder", partial: false, paid: facts.total },
    partial: {
      auto: false,
      why: "Ticket orders can only be refunded in full from here. Make a part refund from the Stripe dashboard.",
    },
  };
}

export type RefundRun =
  | { ok: true; outcome: "refunded"; amount: number; points_returned: number; detail: string | null }
  | { ok: false; error: string };

/**
 * Make the refund with the existing function. `sharePercent` is the share of
 * what was paid that goes back (100 for a full refund). Never throws.
 */
export async function runRefund(facts: SubjectFacts, sharePercent: number): Promise<RefundRun> {
  try {
    if (facts.type === "booking") {
      const sent = await settleCancelled(facts.id, 100 - sharePercent);
      const after: any = await Booking.findById(facts.id).select("payment status").lean();
      if (after?.payment?.refund_error) return { ok: false, error: String(after.payment.refund_error) };
      if (!after?.payment?.settled_at) return { ok: false, error: "The booking changed while this was being decided. Open the case again and check it." };
      // As when a business refunds a completed booking on its dashboard.
      if (sharePercent === 100 && after.status === "completed") {
        await Booking.updateOne({ _id: facts.id, status: "completed" }, { $set: { status: "refunded" } });
      }
      return { ok: true, outcome: "refunded", amount: money(sent.refunded), points_returned: sent.points_returned, detail: null };
    }
    const r = await refundOrder(facts.id, "admin_dispute");
    if (!r.ok) return { ok: false, error: r.error };
    return {
      ok: true,
      outcome: "refunded",
      amount: money(r.amount),
      points_returned: facts.points_used,
      detail: "The order’s tickets no longer work and its places are back on sale.",
    };
  } catch (err: any) {
    logger.error({ err, subject: facts.id }, "Dispute refund failed");
    return { ok: false, error: String(err?.message ?? err).slice(0, 300) };
  }
}

// ── Customer side ──────────────────────────────────────────────────────────

export type NewRequest =
  | { ok: true; doc: any }
  | { ok: false; status: number; code: string; message: string; field?: string };

/** A signed-in person asks WHA to look at a refund for their own booking or ticket order. */
export async function createRefundRequest(
  person: { id: string; name?: string | null; email?: string | null },
  input: { type: DisputeSubject; id: string; reason: string },
): Promise<NewRequest> {
  const doc = await loadSubject(input.type, input.id);
  const owner = doc ? String(input.type === "booking" ? doc.user_id : doc.user) : null;
  // Someone else's booking looks the same as one that doesn't exist.
  if (!doc || owner !== person.id) {
    return { ok: false, status: 404, code: "NOT_FOUND", message: input.type === "booking" ? "Booking not found" : "Ticket order not found", field: "id" };
  }
  const businessId = String(input.type === "booking" ? doc.business_id : doc.business);
  const amount = input.type === "booking" ? money(doc.payment?.amount_paid ?? doc.total_price) : money(doc.totalAmount);
  const who = person.name || person.email || "Customer";
  try {
    const created = await createCase({
      kind: "refund_request",
      status: "open",
      customer_id: new mongoose.Types.ObjectId(person.id),
      business_id: businessId,
      subject_type: input.type,
      subject_id: String(doc._id),
      amount,
      reason: input.reason,
      open_key: `${input.type}:${doc._id}`,
      messages: [{ from: "customer", author_id: person.id, author_name: who, text: input.reason, at: new Date() }],
    });
    const ref = input.type === "booking" ? bookingRef(doc._id) : doc.invoiceNumber;
    await notifyAdmins({
      kind: "refund_request_opened",
      title: "New refund request",
      body: `${who} asked for a refund on ${input.type === "booking" ? "booking" : "ticket order"} ${ref} (${audText(amount)}).`,
      business_id: businessId,
      href: `/super-admin/disputes?case=${created._id}`,
      dedupe_key: `refund_request:${created._id}`,
    });
    return { ok: true, doc: created.toObject() };
  } catch (err: any) {
    if (isDuplicate(err)) {
      return { ok: false, status: 409, code: "ALREADY_OPEN", message: "You already have a refund request open for this. You can add a message to it." };
    }
    throw err;
  }
}

const DECISION_TEXT: Record<string, string> = {
  full_refund: "Full refund",
  partial_refund: "Part refund",
  no_refund: "No refund",
  chargeback_won: "Chargeback won",
  chargeback_lost: "Chargeback lost",
};
export const decisionText = (d: string | null | undefined) => (d ? DECISION_TEXT[d] ?? d : null);

/** A case as its customer sees it: no internal notes and nothing written to the business. */
export function customerCaseView(c: any) {
  return {
    id: String(c._id),
    case_number: c.case_number,
    type: c.subject_type as DisputeSubject | null,
    item_id: c.subject_id ?? null,
    status: c.status as "open" | "waiting" | "resolved",
    waiting_on_you: c.status === "waiting" && c.waiting_on === "customer",
    amount: money(c.amount),
    reason: c.reason,
    decision: c.decision ?? null,
    decision_label: decisionText(c.decision),
    // Only what was actually sent back through WHA.
    refund_amount: c.refund_outcome === "refunded" ? money(c.refund_amount) : null,
    decided_at: iso(c.decided_at),
    created_at: iso(c.created_at),
    messages: (c.messages ?? [])
      .filter((m: any) => m.from === "customer" || (m.from === "admin" && m.to === "customer") || (m.from === "system" && m.to !== "internal"))
      .map((m: any) => ({
        id: String(m._id),
        from: m.from === "admin" ? "wha" : m.from,
        author_name: m.from === "admin" ? "WHA" : m.author_name ?? null,
        text: m.text,
        at: iso(m.at),
      })),
  };
}

// ── Notices ────────────────────────────────────────────────────────────────

const NOTICE_KIND = "refund_case";

/** Tell the customer something about their case (inbox and push). Never throws. */
export async function tellCustomer(c: any, title: string, body: string): Promise<boolean> {
  if (!c.customer_id) return false;
  return notifyUser(String(c.customer_id), { kind: NOTICE_KIND, title, body, related_id: String(c._id) });
}

/** Tell the business something about a case (its inbox and its team's phones). Never throws. */
export async function tellBusiness(c: any, title: string, body: string): Promise<boolean> {
  if (!c.business_id) return false;
  return notifyBusiness(String(c.business_id), { kind: NOTICE_KIND, title, body, related_id: String(c._id) }, ["owner", "admin"]);
}

// ── Stripe chargebacks ─────────────────────────────────────────────────────

export const isStripeDisputeEvent = (type: string) =>
  type === "charge.dispute.created" || type === "charge.dispute.updated" || type === "charge.dispute.closed";

const CLOSED_STRIPE = ["won", "lost", "warning_closed"];
const idOf = (v: unknown): string | null => (typeof v === "string" ? v : v && typeof v === "object" && "id" in v ? String((v as { id: unknown }).id) : null);

/**
 * Store a Stripe dispute as a chargeback case (one per dispute id) and keep it
 * in step: amount, the bank's reason, the evidence deadline and Stripe's
 * status. A closed dispute resolves the case as won or lost. Throws on a
 * database error so Stripe sends the event again.
 */
export async function handleStripeDisputeEvent(event: Stripe.Event): Promise<void> {
  const d = event.data.object as Stripe.Dispute;
  if (!d?.id) return;
  const pi = idOf(d.payment_intent);
  const charge = idOf(d.charge);
  const closed = event.type === "charge.dispute.closed" || CLOSED_STRIPE.includes(d.status);
  const amount = money((Number(d.amount) || 0) / 100);
  const due = d.evidence_details?.due_by ? new Date(d.evidence_details.due_by * 1000) : null;

  let existing: any = await DisputeCase.findOne({ stripe_dispute_id: d.id }).lean();
  let created = false;
  if (!existing) {
    // Match the payment to a booking or a ticket order.
    const booking: any = pi ? await Booking.findOne({ payment_intent_id: pi }).select("_id user_id business_id").lean() : null;
    const order: any = !booking && pi ? await EventTicketPurchase.findOne({ paymentIntentId: pi }).select("_id user business").lean() : null;
    // Card reader payments are on the business's own Stripe account, which the event names.
    const register: any = !booking && !order && event.account ? await Business.findOne({ "payouts.stripe_account_id": event.account }).select("_id").lean() : null;
    // A booking a business added by hand has a user_id that matches no account.
    const customerId = booking?.user_id ?? order?.user ?? null;
    const customer: any = customerId ? await User.findById(customerId).select("_id").lean() : null;
    try {
      const doc = await createCase({
        kind: "chargeback",
        status: "open",
        customer_id: customer?._id ?? null,
        business_id: booking ? String(booking.business_id) : order ? String(order.business) : register ? String(register._id) : null,
        subject_type: booking ? "booking" : order ? "ticket" : null,
        subject_id: booking ? String(booking._id) : order ? String(order._id) : null,
        amount,
        reason: "",
        stripe_dispute_id: d.id,
        stripe_charge_id: charge,
        stripe_payment_intent_id: pi,
        bank_reason: d.reason ?? null,
        evidence_due_by: due,
        stripe_status: d.status ?? null,
        currency: String(d.currency ?? "aud").toUpperCase(),
        messages: [
          {
            from: "system",
            to: "internal",
            text: booking || order ? "The customer’s bank opened a chargeback for this payment." : register ? "A bank opened a chargeback for a payment on this business’s own Stripe account, such as a card reader sale. The business answers it in its Stripe dashboard." : "A bank opened a chargeback for a payment that doesn’t match a booking or ticket order.",
            at: new Date(),
          },
        ],
      });
      existing = doc.toObject();
      created = true;
    } catch (err: any) {
      // Two events for one new dispute arrived together: use the one stored.
      if (!isDuplicate(err)) throw err;
      existing = await DisputeCase.findOne({ stripe_dispute_id: d.id }).lean();
      if (!existing) throw err;
    }
  }

  // An older event arriving after the dispute closed changes nothing.
  const stale = existing.status === "resolved" && !closed;
  if (!stale) {
    const set: Record<string, unknown> = {
      amount,
      bank_reason: d.reason ?? existing.bank_reason ?? null,
      evidence_due_by: due ?? existing.evidence_due_by ?? null,
      stripe_status: d.status ?? null,
      stripe_charge_id: charge ?? existing.stripe_charge_id ?? null,
      stripe_payment_intent_id: pi ?? existing.stripe_payment_intent_id ?? null,
    };
    const update: Record<string, unknown> = { $set: set };
    if (closed && existing.status !== "resolved") {
      const decision = d.status === "won" ? "chargeback_won" : d.status === "lost" ? "chargeback_lost" : null;
      Object.assign(set, { status: "resolved", waiting_on: null, decision, decided_at: new Date(), resolved_at: new Date() });
      update.$push = {
        messages: {
          from: "system",
          to: "internal",
          text:
            d.status === "won"
              ? "The bank closed the chargeback in WHA’s favour. The money stays."
              : d.status === "lost"
                ? "The bank closed the chargeback in the customer’s favour. The money went back to them."
                : "The bank closed this without a chargeback.",
          at: new Date(),
        },
      };
    }
    await DisputeCase.updateOne({ _id: existing._id }, update);
  }

  if (created) {
    await notifyAdmins({
      kind: "chargeback_opened",
      title: "New chargeback",
      body: `A bank opened a chargeback for ${audText(amount)}${d.reason ? ` (${String(d.reason).replace(/_/g, " ")})` : ""}.${due ? ` Evidence is due ${due.toLocaleDateString("en-AU", { day: "numeric", month: "short", timeZone: "Australia/Sydney" })}.` : ""}`,
      business_id: existing.business_id ?? null,
      href: `/super-admin/disputes?case=${existing._id}`,
      dedupe_key: `chargeback:${d.id}`,
    });
  } else if (closed && !stale && existing.status !== "resolved") {
    await notifyAdmins({
      kind: "chargeback_closed",
      title: d.status === "won" ? "Chargeback won" : d.status === "lost" ? "Chargeback lost" : "Chargeback closed",
      body: `${existing.case_number}: the bank closed the chargeback for ${audText(amount)}.`,
      business_id: existing.business_id ?? null,
      href: `/super-admin/disputes?case=${existing._id}`,
      dedupe_key: `chargeback_closed:${d.id}`,
    });
  }
}

// ── Admin views ────────────────────────────────────────────────────────────

/** Customers and businesses for a page of cases, in two queries. */
export async function peopleFor(cases: any[]) {
  const userIds = [...new Set(cases.map((c) => c.customer_id).filter(Boolean).map(String))];
  const bizIds = [...new Set(cases.map((c) => c.business_id).filter((b) => isOid(b)))] as string[];
  const [users, businesses] = await Promise.all([
    userIds.length ? User.find({ _id: { $in: userIds } }).select("name first_name last_name email image").lean<any[]>() : [],
    bizIds.length ? Business.find({ _id: { $in: bizIds } }).select("business_name image slug").lean<any[]>() : [],
  ]);
  return {
    users: new Map(users.map((u) => [String(u._id), u])),
    businesses: new Map(businesses.map((b) => [String(b._id), b])),
  };
}

/** A case as a row of the admin table. */
export function adminCaseRow(c: any, people: Awaited<ReturnType<typeof peopleFor>>, subjectRef: string | null) {
  const u = c.customer_id ? people.users.get(String(c.customer_id)) : null;
  const b = c.business_id ? people.businesses.get(String(c.business_id)) : null;
  return {
    id: String(c._id),
    case_number: c.case_number as string,
    kind: c.kind as "refund_request" | "chargeback",
    status: c.status as "open" | "waiting" | "resolved",
    waiting_on: (c.waiting_on ?? null) as "customer" | "business" | null,
    // Null when there is no WHA account (an unmatched chargeback) or it was deleted.
    customer: u ? { id: String(u._id), name: displayName(u), email: u.email ?? null, image: u.image ?? null } : null,
    business: b ? { id: String(b._id), name: b.business_name ?? null, image: b.image ?? null } : null,
    subject: c.subject_type ? { type: c.subject_type as DisputeSubject, id: String(c.subject_id), ref: subjectRef } : null,
    amount: money(c.amount),
    currency: (c.currency ?? "AUD") as string,
    reason: c.kind === "chargeback" ? c.bank_reason ?? null : c.reason ?? null,
    decision: (c.decision ?? null) as string | null,
    opened_at: iso(c.created_at) as string,
    // Chargebacks only: when the bank needs evidence by.
    deadline: iso(c.evidence_due_by),
    resolved_at: iso(c.resolved_at),
  };
}

/** References for a page of cases: a booking's WHA-XXXXXX or an order's invoice number. */
export async function subjectRefs(cases: any[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const orderIds: string[] = [];
  for (const c of cases) {
    if (c.subject_type === "booking" && c.subject_id) out.set(String(c._id), bookingRef(c.subject_id));
    else if (c.subject_type === "ticket" && isOid(c.subject_id)) orderIds.push(c.subject_id);
  }
  if (orderIds.length) {
    const orders = await EventTicketPurchase.find({ _id: { $in: orderIds } }).select("invoiceNumber").lean<any[]>();
    const byId = new Map(orders.map((o) => [String(o._id), o.invoiceNumber as string]));
    for (const c of cases) {
      if (c.subject_type === "ticket" && byId.has(String(c.subject_id))) out.set(String(c._id), byId.get(String(c.subject_id))!);
    }
  }
  return out;
}

export function adminMessages(c: any) {
  return (c.messages ?? []).map((m: any) => ({
    id: String(m._id),
    from: m.from as "customer" | "business" | "admin" | "system",
    to: (m.to ?? null) as "customer" | "business" | "internal" | null,
    author_name: m.author_name ?? null,
    text: m.text as string,
    at: iso(m.at) as string,
  }));
}

export const stripeDisputeUrl = (id: string) => `https://dashboard.stripe.com/disputes/${id}`;

/** One case with everything the admin drawer shows. */
export async function adminCaseDetail(c: any, role: "super" | "admin") {
  const [people, refs, facts] = await Promise.all([peopleFor([c]), subjectRefs([c]), subjectFacts(c.subject_type ?? null, c.subject_id ?? null)]);
  const plan = refundPlan(facts);
  const isRequest = c.kind === "refund_request";
  return {
    ...adminCaseRow(c, people, refs.get(String(c._id)) ?? null),
    // What the customer wrote when they asked (refund requests).
    customer_reason: isRequest ? (c.reason as string) : null,
    messages: adminMessages(c),
    // Null when the case has no booking or order, or it no longer exists.
    facts,
    // Refund requests that are not resolved: what "full" and "part" would do.
    refund: isRequest && c.status !== "resolved" ? { full: plan.full, partial: plan.partial, role_can_refund: role === "super" } : null,
    outcome: c.decision || c.status === "resolved"
      ? {
          decision: (c.decision ?? null) as string | null,
          label: decisionText(c.decision),
          decided_by: (c.decided_by_name ?? null) as string | null,
          decided_at: iso(c.decided_at),
          decided_amount: c.decided_amount == null ? null : money(c.decided_amount),
          // Money actually sent back from here; null when none was.
          refund_amount: c.refund_outcome === "refunded" ? money(c.refund_amount) : null,
          refund_outcome: (c.refund_outcome ?? null) as "refunded" | "failed" | "manual" | "none" | null,
          refund_detail: (c.refund_detail ?? null) as string | null,
          note: (c.decision_note ?? null) as string | null,
        }
      : null,
    stripe: c.kind === "chargeback" && c.stripe_dispute_id
      ? {
          dispute_id: c.stripe_dispute_id as string,
          status: (c.stripe_status ?? null) as string | null,
          bank_reason: (c.bank_reason ?? null) as string | null,
          evidence_due_by: iso(c.evidence_due_by),
          payment_intent_id: (c.stripe_payment_intent_id ?? null) as string | null,
          dashboard_url: stripeDisputeUrl(c.stripe_dispute_id),
        }
      : null,
  };
}
