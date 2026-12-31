import mongoose from "mongoose";
import Booking from "@/server/models/Booking.model";
import { Service } from "@/server/models/Service.model";
import PosProduct from "@/server/models/PosProduct.model";
import PosOrder, { type PosMethod } from "@/server/models/PosOrder.model";
import { nextCount } from "@/server/models/Counter.model";
import type { MemberRole } from "@/server/models/BusinessMember.model";
import type { AuthUser } from "./authUser";
import { bizLookups, businessTz } from "./bizBookings";
import { bookingRef } from "./bookingTerms";
import { addDays, dayStart, fmtTime, localDate } from "./feedTime";
import { bad, fail, isCents, isId, KEY, MAX_STOCK, personName, productItem, text, type PosFail } from "./posCommon";
import { openShiftId } from "./posShifts";
import { refundOnCard } from "./posStripe";
import { READER_MIN_CENTS } from "@/lib/pos/readerFee";
import PosCardPayment from "@/server/models/PosCardPayment.model";
import { moveOrderStock } from "./posStock";
import { cashDue, posTotals, refundGst, roundCash, toCents, type PosDiscount } from "@/lib/pos/totals";

// The register (/dashboard/pos): sales taken in person. The business gets this
// money directly (cash, or its own card terminal), so nothing here touches
// Stripe or WHA's weekly payouts. A booking paid at the register gets
// `pos_order_id` only: its `payment` and `payment_status`, which payouts read,
// stay as they are.

const MAX_LINES = 100;
const MAX_QTY = 999;

export const canManagePos = (role: MemberRole) => role === "owner" || role === "admin";

// ── What can be sold ────────────────────────────────────────────────────────

/** "From" and "Custom" services have no set price: the seller enters it. */
const openPrice = (s: any) => s.price_type === "From" || s.price_type === "Custom";
const servicePrice = (s: any) => (s.price_type === "Free" ? 0 : toCents(s.base_price));

export async function posCatalog(business: any, role: MemberRole) {
  const id = String(business._id);
  const [services, products] = await Promise.all([
    Service.find({ business_id: id, is_active: true }).select("name title category base_price price_type").sort({ name: 1 }).lean<any[]>(),
    PosProduct.find({ business_id: id, is_active: true }).sort({ name: 1 }).lean<any[]>(),
  ]);
  return {
    gst_registered: !!business.gst_registered,
    abn: (business.abn_number as string) || null,
    can_manage: canManagePos(role),
    services: services.map((s) => ({
      id: String(s._id),
      name: (s.title || s.name) as string,
      category: (s.category ?? "") as string,
      price_cents: servicePrice(s),
      open_price: openPrice(s),
    })),
    products: products.map(productItem),
  };
}

export function parseProduct(body: any, partial: boolean): { ok: true; set: Record<string, unknown> } | PosFail {
  if (!body || typeof body !== "object") return bad("body", "Send a JSON body");
  const set: Record<string, unknown> = {};
  if (!partial || body.name !== undefined) {
    const name = typeof body.name === "string" ? body.name.trim() : "";
    if (!name || name.length > 80) return bad("name", "Enter a name (up to 80 characters)");
    set.name = name;
  }
  if (!partial || body.price_cents !== undefined) {
    if (!isCents(body.price_cents)) return bad("price_cents", "Enter a price");
    set.price_cents = body.price_cents;
  }
  if (body.category !== undefined) {
    if (typeof body.category !== "string" || body.category.trim().length > 40) return bad("category", "The category can be up to 40 characters");
    set.category = body.category.trim();
  }
  if (body.gst_free !== undefined) {
    if (typeof body.gst_free !== "boolean") return bad("gst_free", "gst_free must be true or false");
    set.gst_free = body.gst_free;
  }
  const count = (v: unknown) => typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= MAX_STOCK;
  if (body.low_stock_at !== undefined) {
    if (body.low_stock_at !== null && !count(body.low_stock_at)) return bad("low_stock_at", "Enter a whole number");
    set.low_stock_at = body.low_stock_at;
  }
  // Stock is set here only for a new product, or to stop tracking it; other changes are stock moves.
  if (!partial && body.stock != null) {
    if (!count(body.stock)) return bad("stock", "Enter a whole number");
    set.stock = body.stock;
  }
  if (partial && body.track_stock !== undefined) {
    if (body.track_stock !== false) return bad("track_stock", "Count the product to start tracking it");
    set.stock = null;
  }
  if (!Object.keys(set).length) return bad("body", "Nothing to change");
  return { ok: true, set };
}

// ── Bookings with something left to pay ─────────────────────────────────────

const PAYABLE = ["confirmed", "rescheduled", "arrived", "completed"];

/** What a booking still owes at the venue, in cents. */
export function bookingDueCents(b: any): number {
  if (b.pos_order_id || !PAYABLE.includes(b.status)) return 0;
  if (b.payment) return toCents(b.payment.due_at_venue ?? 0);
  // Without `payment` it is a website booking: paid in full online, or not at all.
  return ["pending", "unpaid", "failed"].includes(b.payment_status) ? toCents(b.total_price) : 0;
}

/**
 * Today's unpaid bookings, plus any from the last 12 hours so a late night
 * doesn't lose them at midnight; or the one asked for, whatever its day.
 */
export async function posBookings(business: any, bookingId: string | null, now = new Date()) {
  const id = String(business._id);
  const tz = businessTz(business);
  const today = localDate(now, tz);
  const from = new Date(Math.min(dayStart(today, tz).getTime(), now.getTime() - 12 * 3_600_000));
  const when = bookingId
    ? { _id: new mongoose.Types.ObjectId(bookingId) }
    : { start_time: { $gte: from, $lt: dayStart(addDays(today, 1), tz) } };
  const rows = (await Booking.find({ business_id: id, status: { $in: PAYABLE }, ...when }).sort({ start_time: 1 }).limit(500).lean<any[]>()).filter((b) => bookingDueCents(b) > 0);
  const l = await bizLookups(rows);
  return rows.map((b) => {
    const u = l.users.get(String(b.user_id));
    const s = l.services.get(String(b.service_id));
    const start = new Date(b.start_time);
    return {
      id: String(b._id),
      ref: bookingRef(b._id),
      service_name: (s?.title || s?.name || "Service") as string,
      customer_name: (b.client?.name || u?.name || [u?.first_name, u?.last_name].filter(Boolean).join(" ") || "Customer") as string,
      date: localDate(start, tz),
      time_text: fmtTime(start, tz),
      due_cents: bookingDueCents(b),
    };
  });
}

// ── Selling ─────────────────────────────────────────────────────────────────

type Line = { kind: "service" | "product" | "custom" | "booking"; ref_id: mongoose.Types.ObjectId | null; name: string; unit_cents: number; quantity: number; gst_free: boolean };

/** The sale's lines with names and prices from our own records, never the screen's. */
async function readLines(businessId: string, raw: unknown): Promise<{ ok: true; lines: Line[]; booking: any } | PosFail> {
  if (!Array.isArray(raw) || !raw.length) return bad("lines", "Add something to the sale first");
  if (raw.length > MAX_LINES) return bad("lines", `A sale can have up to ${MAX_LINES} lines`);
  const idsOf = (kind: string) => raw.filter((l: any) => l?.kind === kind && isId(l.id)).map((l: any) => l.id);
  const [services, products] = await Promise.all([
    Service.find({ _id: { $in: idsOf("service") }, business_id: businessId, is_active: true }).select("name title base_price price_type").lean<any[]>(),
    PosProduct.find({ _id: { $in: idsOf("product") }, business_id: businessId, is_active: true }).lean<any[]>(),
  ]);
  const byId = (xs: any[]) => new Map(xs.map((x) => [String(x._id), x]));
  const S = byId(services);
  const P = byId(products);
  const lines: Line[] = [];
  let booking: any = null;
  for (const l of raw as any[]) {
    const quantity = l?.quantity ?? 1;
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_QTY) return bad("lines", `Quantities must be 1 to ${MAX_QTY}`);
    if (l?.kind === "custom") {
      if (!isCents(l.unit_cents) || l.unit_cents === 0) return bad("lines", "Enter an amount for the custom item");
      lines.push({ kind: "custom", ref_id: null, name: text(l.name, 80) || "Custom amount", unit_cents: l.unit_cents, quantity, gst_free: l.gst_free === true });
    } else if (l?.kind === "service" || l?.kind === "product") {
      const item = isId(l.id) ? (l.kind === "service" ? S : P).get(l.id.toLowerCase()) : null;
      if (!item) return fail(409, "ITEM_UNAVAILABLE", "Something in this sale is no longer for sale. Remove it and try again.", "lines");
      if (l.kind === "product") {
        lines.push({ kind: "product", ref_id: item._id, name: item.name, unit_cents: item.price_cents, quantity, gst_free: !!item.gst_free });
      } else {
        const open = openPrice(item);
        if (open && !isCents(l.unit_cents)) return bad("lines", `Enter a price for ${item.title || item.name}`);
        lines.push({ kind: "service", ref_id: item._id, name: item.title || item.name, unit_cents: open ? l.unit_cents : servicePrice(item), quantity, gst_free: false });
      }
    } else if (l?.kind === "booking") {
      if (booking) return bad("lines", "Take payment for one booking at a time");
      if (quantity !== 1) return bad("lines", "A booking can only be paid once");
      booking = isId(l.id) ? await Booking.findOne({ _id: l.id, business_id: businessId }).lean<any>() : null;
      if (!booking) return fail(404, "BOOKING_NOT_FOUND", "Booking not found", "lines");
      const due = bookingDueCents(booking);
      if (due <= 0) return fail(409, "NOTHING_DUE", "There's nothing left to pay on this booking.", "lines");
      const s: any = await Service.findById(booking.service_id).select("name title").lean();
      lines.push({ kind: "booking", ref_id: booking._id, name: `${s?.title || s?.name || "Booking"} (${bookingRef(booking._id)})`, unit_cents: due, quantity: 1, gst_free: false });
    } else return bad("lines", "Unknown item in this sale");
  }
  return { ok: true, lines, booking };
}

function readDiscount(raw: any): { ok: true; discount: PosDiscount | null } | PosFail {
  if (raw == null) return { ok: true, discount: null };
  const { type, value } = raw;
  if (type === "percent" && typeof value === "number" && value > 0 && value <= 100) return { ok: true, discount: { type, value: Math.round(value * 100) / 100 } };
  if (type === "amount" && isCents(value) && value > 0) return { ok: true, discount: { type, value } };
  return bad("discount", "Enter a discount of up to 100%, or an amount");
}

type SalePayment = { method: PosMethod; amount_cents: number; tendered_cents: number | null; change_cents: number | null; reference: string | null };

/** Check the payments cover the sale exactly, and work out cash rounding and change. */
function readPayments(raw: unknown, total: number, reader: boolean): { ok: true; payments: SalePayment[]; rounding: number; paid: number } | PosFail {
  const list = raw ?? [];
  if (!Array.isArray(list) || list.length > 10) return bad("payments", "Send up to 10 payments");
  const cards: SalePayment[] = [];
  let tendered: number | null = null;
  for (const p of list as any[]) {
    if (p?.method === "external_card") {
      if (!isCents(p.amount_cents, 1e9) || p.amount_cents === 0) return bad("payments", "Enter the amount paid by card");
      cards.push({ method: "external_card", amount_cents: p.amount_cents, tendered_cents: null, change_cents: null, reference: text(p.reference, 40) || null });
    } else if (p?.method === "reader_card" && reader) {
      if (cards.some((c) => c.method === "reader_card")) return bad("payments", "Use the card reader once per sale");
      if (!isCents(p.amount_cents, 1e9) || p.amount_cents < READER_MIN_CENTS) return bad("payments", `Card reader payments start at ${READER_MIN_CENTS} cents`);
      cards.push({ method: "reader_card", amount_cents: p.amount_cents, tendered_cents: null, change_cents: null, reference: null });
    } else if (p?.method === "cash") {
      if (tendered != null) return bad("payments", "Put all the cash in one payment");
      if (!isCents(p.tendered_cents, 1e9)) return bad("payments", "Enter the cash received");
      tendered = p.tendered_cents as number;
    } else return bad("payments", "Pay by cash or card");
  }
  const byCard = cards.reduce((n, p) => n + p.amount_cents, 0);
  if (byCard > total) return bad("payments", "The card payments are more than the total");
  if (tendered == null) {
    if (byCard !== total) return fail(400, "UNDERPAID", "The payments don't cover the total", "payments");
    return { ok: true, payments: cards, rounding: 0, paid: byCard };
  }
  const { due, rounding } = cashDue(total, byCard);
  if (tendered < due) return fail(400, "UNDERPAID", "The cash received doesn't cover what's due", "payments");
  const cash = { method: "cash" as PosMethod, amount_cents: due, tendered_cents: tendered, change_cents: tendered - due, reference: null };
  return { ok: true, payments: [...cards, cash], rounding, paid: byCard + due };
}

export type PricedSale = {
  key: string;
  lines: (Line & { net_cents: number })[];
  discount: PosDiscount | null;
  totals: ReturnType<typeof posTotals>;
  payments: SalePayment[];
  rounding: number;
  paid: number;
  booking: any;
  customer_name: string | null;
};

/** The sale's idempotency key, or null when it isn't usable. */
export const saleKey = (body: any): string | null => (typeof body?.idempotency_key === "string" && KEY.test(body.idempotency_key) ? body.idempotency_key : null);

export const findSale = (businessId: string, key: string) => PosOrder.findOne({ business_id: businessId, idempotency_key: key }).lean<any>();

/** Check a sale and price it from our own records. `reader`: whether part of it may be paid on a card reader. */
export async function priceSale(business: any, role: MemberRole, body: any, reader: boolean): Promise<{ ok: true; sale: PricedSale } | PosFail> {
  const key = saleKey(body);
  if (!key) return bad("idempotency_key", "idempotency_key is required");
  const read = await readLines(String(business._id), body.lines);
  if (!read.ok) return read;
  const disc = readDiscount(body.discount);
  if (!disc.ok) return disc;
  if (disc.discount && !canManagePos(role)) return fail(403, "ROLE_NOT_ALLOWED", "Only an owner or admin can give a discount", "discount");
  const totals = posTotals(read.lines, disc.discount, !!business.gst_registered);
  if (body.total_cents !== totals.total_cents) return fail(409, "PRICE_CHANGED", "A price has changed since you started. Check the new total and try again.", "total_cents");
  const pay = readPayments(body.payments, totals.total_cents, reader);
  if (!pay.ok) return pay;
  return {
    ok: true,
    sale: {
      key,
      lines: read.lines.map((l, i) => ({ ...l, net_cents: totals.net_cents[i] })),
      discount: disc.discount,
      totals,
      payments: pay.payments,
      rounding: pay.rounding,
      paid: pay.paid,
      booking: read.booking,
      customer_name: text(body.customer_name, 80) || null,
    },
  };
}

/** Hold the sale's booking for one order: only one can settle it, and only while it is as we priced it. */
export async function claimBooking(businessId: string, booking: any, orderId: mongoose.Types.ObjectId): Promise<boolean> {
  if (!booking) return true;
  const claimed = await Booking.updateOne(
    { _id: booking._id, business_id: businessId, status: booking.status, payment_status: booking.payment_status, total_price: booking.total_price, pos_order_id: null },
    { $set: { pos_order_id: orderId } },
  );
  return !!claimed.modifiedCount;
}
export const releaseBooking = async (bookingId: unknown, orderId: unknown) => {
  if (bookingId) await Booking.updateOne({ _id: bookingId, pos_order_id: orderId }, { $unset: { pos_order_id: "" } });
};
export const bookingChanged = fail(409, "BOOKING_CHANGED", "This booking has just changed or been paid. Refresh and check it.", "lines");

/** Everything about the order except its number and shift, which it gets when it is recorded. */
export const orderFields = (business: any, person: AuthUser, orderId: mongoose.Types.ObjectId, s: PricedSale) => ({
  _id: orderId,
  business_id: String(business._id),
  idempotency_key: s.key,
  lines: s.lines,
  ...(s.discount ? { discount: s.discount } : {}),
  subtotal_cents: s.totals.subtotal_cents,
  discount_cents: s.totals.discount_cents,
  total_cents: s.totals.total_cents,
  rounding_cents: s.rounding,
  paid_cents: s.paid,
  gst_cents: s.totals.gst_cents,
  payments: s.payments,
  booking_id: s.booking?._id ?? null,
  customer_name: s.customer_name,
  sold_by_id: person.id,
  sold_by_name: personName(person),
  seller: {
    name: business.business_name,
    abn: business.abn_number ?? "",
    address: business.location ?? "",
    phone: business.phone_number ?? "",
    gst_registered: !!business.gst_registered,
  },
});

/** Record the order. Throws a duplicate-key error (11000) when it or its key is already recorded. */
export async function insertOrder(fields: any): Promise<any> {
  // The unique indexes are what stop double sales: make sure they exist.
  await PosOrder.init();
  const order = await PosOrder.create({ ...fields, number: await nextCount(`pos_order:${fields.business_id}`), shift_id: await openShiftId(fields.business_id) });
  return order.toObject();
}

/** Take what an order sold out of stock. Once per order, however often it is called. */
export const takeStock = (o: any) =>
  moveOrderStock(o.business_id, "sale", `sale:${o._id}`, o._id, soldProducts(o.lines), { id: String(o.sold_by_id), name: o.sold_by_name } as AuthUser);

/**
 * Record a sale: { idempotency_key, lines, discount?, payments, total_cents,
 * customer_name? }. `total_cents` is what the screen showed; if our prices
 * give another total the sale is refused, so nobody is charged a surprise.
 * Sales with a card reader payment start in posCard.ts instead.
 */
export async function createSale(business: any, role: MemberRole, person: AuthUser, body: any): Promise<{ ok: true; order: any; created: boolean } | PosFail> {
  if (!body || typeof body !== "object") return bad("body", "Send a JSON body");
  const key = saleKey(body);
  if (!key) return bad("idempotency_key", "idempotency_key is required");
  const businessId = String(business._id);
  const existing = await findSale(businessId, key);
  if (existing) return { ok: true, order: existing, created: false };
  if (await PosCardPayment.exists({ business_id: businessId, sale_key: key, open: true })) {
    return fail(409, "CARD_PAYMENT_OPEN", "A card payment is still open for this sale. Finish or cancel it first.");
  }

  const priced = await priceSale(business, role, body, false);
  if (!priced.ok) return priced;
  const orderId = new mongoose.Types.ObjectId();
  const { booking } = priced.sale;
  if (!(await claimBooking(businessId, booking, orderId))) {
    const same = await findSale(businessId, key);
    return same ? { ok: true, order: same, created: false } : bookingChanged;
  }
  let order: any;
  try {
    order = await insertOrder(orderFields(business, person, orderId, priced.sale));
  } catch (err: any) {
    await releaseBooking(booking?._id, orderId);
    if (err?.code === 11000) {
      const same = await findSale(businessId, key);
      if (same) return { ok: true, order: same, created: false };
    }
    throw err;
  }
  await takeStock(order);
  return { ok: true, order, created: true };
}

// ── Refunds ─────────────────────────────────────────────────────────────────

export const findOrder = (businessId: string, orderId: string) =>
  isId(orderId) ? PosOrder.findOne({ _id: orderId, business_id: businessId }).lean<any>() : Promise.resolve(null);

type Counted = { product_id: string; quantity: number };

/** Quantities added up by product. */
function addUp(items: Counted[]): Counted[] {
  const by = new Map<string, number>();
  for (const i of items) by.set(i.product_id, (by.get(i.product_id) ?? 0) + i.quantity);
  return [...by].map(([product_id, quantity]) => ({ product_id, quantity }));
}
const soldProducts = (lines: any[]) => addUp(lines.filter((l) => l.kind === "product" && l.ref_id).map((l) => ({ product_id: String(l.ref_id), quantity: l.quantity })));
const restockedProducts = (o: any) => addUp((o.refunds as any[]).flatMap((r) => (r.restocked ?? []).map((x: any) => ({ product_id: String(x.product_id), quantity: x.quantity }))));

/** Products coming back with a refund: never more than were sold, less any already returned. */
function readRestock(o: any, raw: unknown): { ok: true; items: Counted[] } | PosFail {
  if (raw == null) return { ok: true, items: [] };
  if (!Array.isArray(raw) || raw.length > MAX_LINES || raw.some((r) => !isId(r?.product_id) || !Number.isInteger(r.quantity) || r.quantity < 1)) return bad("restock", "Check the items going back in stock");
  const items = addUp(raw.map((r) => ({ product_id: r.product_id.toLowerCase(), quantity: r.quantity })));
  const of = (xs: Counted[], id: string) => xs.find((x) => x.product_id === id)?.quantity ?? 0;
  const sold = soldProducts(o.lines);
  const back = restockedProducts(o);
  if (items.some((i) => i.quantity > of(sold, i.product_id) - of(back, i.product_id))) return fail(409, "RESTOCK_TOO_MANY", "That's more than was sold.", "restock");
  return { ok: true, items };
}

/**
 * Record money given back: { key, amount_cents, method, reason?, restock? }. Up
 * to what was paid, in total. `restock` is [{ product_id, quantity }] to put back.
 */
export async function refundSale(businessId: string, orderId: string, person: AuthUser, body: any, now = new Date()): Promise<{ ok: true; order: any } | PosFail> {
  if (!body || typeof body !== "object") return bad("body", "Send a JSON body");
  if (typeof body.key !== "string" || !KEY.test(body.key)) return bad("key", "key is required");
  const onReader = body.method === "reader_card";
  if (body.method !== "cash" && body.method !== "external_card" && !onReader) return bad("method", "Refund by cash or card");
  const amount = body.amount_cents;
  if (!isCents(amount, 1e9) || amount === 0) return bad("amount_cents", "Enter an amount to refund");
  const o = await findOrder(businessId, orderId);
  if (!o) return fail(404, "ORDER_NOT_FOUND", "Sale not found");
  const again = o.refunds.find((r: any) => r.key === body.key);
  if (again) return again.stripe_status === "pending" ? sendCardRefund(o, body.key) : { ok: true, order: o };
  const left = o.paid_cents - o.refunded_cents;
  if (amount > left) return fail(409, "REFUND_TOO_LARGE", "That's more than is left to refund on this sale.", "amount_cents");
  if (onReader && amount > readerRefundable(o)) return fail(409, "REFUND_TOO_LARGE", "That's more than was paid on the card reader. Refund the rest another way.", "amount_cents");
  const restock = readRestock(o, body.restock);
  if (!restock.ok) return restock;
  const refunded = o.refunded_cents + amount;
  const full = refunded === o.paid_cents;
  const updated = await PosOrder.findOneAndUpdate(
    { _id: o._id, refunded_cents: o.refunded_cents, "refunds.key": { $ne: body.key } },
    {
      $set: { refunded_cents: refunded, status: full ? "refunded" : "partially_refunded" },
      $push: {
        refunds: {
          key: body.key,
          method: body.method,
          amount_cents: amount,
          paid_out_cents: body.method === "cash" ? roundCash(amount) : amount,
          gst_cents: refundGst(o.gst_cents, o.paid_cents, o.refunded_cents, amount),
          reason: text(body.reason, 200) || null,
          ...(onReader ? { stripe_status: "pending" } : {}),
          shift_id: await openShiftId(businessId),
          restocked: restock.items,
          by_id: person.id,
          by_name: personName(person),
          at: now,
        },
      },
    },
    { returnDocument: "after" },
  ).lean<any>();
  if (!updated) {
    const fresh = await findOrder(businessId, orderId);
    if (fresh?.refunds.some((r: any) => r.key === body.key)) return { ok: true, order: fresh };
    return fail(409, "ORDER_CHANGED", "This sale has just changed. Refresh and try again.");
  }
  if (onReader) return sendCardRefund(updated, body.key);
  await afterRefund(updated, body.key);
  return { ok: true, order: updated };
}

/** What can still go back to the card through Stripe. */
function readerRefundable(o: any): number {
  const sum = (xs: any[]) => xs.filter((x) => x.method === "reader_card").reduce((n, x) => n + x.amount_cents, 0);
  // Never more than is left on the sale: some may have gone back in cash.
  return Math.min(sum(o.payments) - sum(o.refunds), o.paid_cents - o.refunded_cents);
}

/** Once the money has gone back: returned items, and the booking when nothing is left paid. */
async function afterRefund(o: any, key: string) {
  const r = o.refunds.find((x: any) => x.key === key);
  const items = addUp((r.restocked ?? []).map((x: any) => ({ product_id: String(x.product_id), quantity: x.quantity })));
  await moveOrderStock(o.business_id, "refund", `refund:${key}`, o._id, items, { id: String(r.by_id), name: r.by_name } as AuthUser);
  if (o.status === "refunded") await releaseBooking(o.booking_id, o._id);
}

/**
 * Send a refund, already saved on the sale as pending, to the customer's card.
 * Refused by Stripe: it comes off the sale again. No clear answer: it stays
 * pending, and is finished by the next try or by settleOpen (posCard.ts).
 */
export async function sendCardRefund(o: any, key: string): Promise<{ ok: true; order: any } | PosFail> {
  const r = o.refunds.find((x: any) => x.key === key);
  const paid = o.payments.find((p: any) => p.method === "reader_card")?.stripe;
  if (!r || !paid) return fail(409, "ORDER_CHANGED", "This sale has just changed. Refresh and try again.");
  const sent = await refundOnCard(paid.account_id, paid.payment_intent_id, r.amount_cents, key);
  if (sent.state === "unclear") return fail(502, "REFUND_UNCONFIRMED", "We couldn’t confirm the refund with Stripe. Press the button again; it won’t be refunded twice.");
  if (sent.state === "done") {
    await PosOrder.updateOne({ _id: o._id, refunds: { $elemMatch: { key, stripe_status: "pending" } } }, { $set: { "refunds.$.stripe_status": "done", "refunds.$.stripe_refund_id": sent.id } });
    const done = await PosOrder.findById(o._id).lean<any>();
    await afterRefund(done, key);
    return { ok: true, order: done };
  }
  for (let i = 0; i < 5; i++) {
    const now = await PosOrder.findById(o._id).lean<any>();
    const mine = now.refunds.find((x: any) => x.key === key && x.stripe_status === "pending");
    if (!mine) break;
    const left = now.refunded_cents - mine.amount_cents;
    const undone = await PosOrder.updateOne(
      { _id: o._id, refunded_cents: now.refunded_cents, refunds: { $elemMatch: { key, stripe_status: "pending" } } },
      { $set: { refunded_cents: left, status: left ? "partially_refunded" : "paid" }, $pull: { refunds: { key } } },
    );
    if (undone.modifiedCount) break;
  }
  return fail(502, "REFUND_REFUSED", sent.message);
}

// ── Views ───────────────────────────────────────────────────────────────────

export function orderView(o: any, tz: string) {
  const at = new Date(o.created_at);
  const back = restockedProducts(o);
  return {
    id: String(o._id),
    number: o.number as number,
    status: o.status as "paid" | "partially_refunded" | "refunded",
    created_at: at.toISOString(),
    date: localDate(at, tz),
    time_text: fmtTime(at, tz),
    lines: (o.lines as any[]).map((l: any) => ({ kind: l.kind as string, name: l.name as string, unit_cents: l.unit_cents as number, quantity: l.quantity as number, gst_free: !!l.gst_free })),
    /** What was sold from the products list, and how many of each have come back. */
    products: soldProducts(o.lines).map((p) => ({
      ...p,
      name: (o.lines as any[]).find((l) => String(l.ref_id) === p.product_id)!.name as string,
      restocked: back.find((b) => b.product_id === p.product_id)?.quantity ?? 0,
    })),
    subtotal_cents: o.subtotal_cents as number,
    discount_cents: o.discount_cents as number,
    total_cents: o.total_cents as number,
    rounding_cents: o.rounding_cents as number,
    paid_cents: o.paid_cents as number,
    gst_cents: o.gst_cents as number,
    refunded_cents: o.refunded_cents as number,
    payments: (o.payments as any[]).map((p: any) => ({
      method: p.method as PosMethod,
      amount_cents: p.amount_cents as number,
      tendered_cents: (p.tendered_cents ?? null) as number | null,
      change_cents: (p.change_cents ?? null) as number | null,
      reference: (p.reference ?? null) as string | null,
      card: p.stripe
        ? {
            brand: (p.stripe.brand ?? "") as string,
            last4: (p.stripe.last4 ?? "") as string,
            app_name: (p.stripe.app_name ?? null) as string | null,
            aid: (p.stripe.aid ?? null) as string | null,
            auth_code: (p.stripe.auth_code ?? null) as string | null,
          }
        : null,
    })),
    /** What can still be refunded to the card through Stripe. */
    reader_refundable_cents: readerRefundable(o),
    refunds: (o.refunds as any[]).map((r: any) => ({
      method: r.method as PosMethod,
      amount_cents: r.amount_cents as number,
      paid_out_cents: r.paid_out_cents as number,
      gst_cents: r.gst_cents as number,
      /** Stripe hasn't confirmed it yet. */
      pending: r.stripe_status === "pending",
      reason: (r.reason ?? null) as string | null,
      by_name: (r.by_name ?? null) as string | null,
      date: localDate(new Date(r.at), tz),
      time_text: fmtTime(new Date(r.at), tz),
    })),
    booking_id: o.booking_id ? String(o.booking_id) : null,
    customer_name: (o.customer_name ?? null) as string | null,
    sold_by_name: (o.sold_by_name ?? null) as string | null,
    seller: {
      name: (o.seller?.name ?? "") as string,
      abn: (o.seller?.abn ?? "") as string,
      address: (o.seller?.address ?? "") as string,
      phone: (o.seller?.phone ?? "") as string,
      gst_registered: !!o.seller?.gst_registered,
    },
  };
}
export type PosOrderView = ReturnType<typeof orderView>;

/** One day's sales, newest first, with what was taken and given back that day. */
export async function posDay(business: any, date: string | null, now = new Date()) {
  const id = String(business._id);
  const tz = businessTz(business);
  const day = date ?? localDate(now, tz);
  const from = dayStart(day, tz);
  const to = dayStart(addDays(day, 1), tz);
  const within = { $gte: from, $lt: to };
  const [orders, refunded] = await Promise.all([
    PosOrder.find({ business_id: id, created_at: within }).sort({ created_at: -1 }).lean<any[]>(),
    PosOrder.find({ business_id: id, "refunds.at": within }).select("refunds").lean<any[]>(),
  ]);
  const refunds = refunded.flatMap((o) => o.refunds).filter((r: any) => new Date(r.at) >= from && new Date(r.at) < to);
  const sum = (xs: any[], f: (x: any) => number) => xs.reduce((n, x) => n + f(x), 0);
  const payments = orders.flatMap((o) => o.payments);
  const by = (m: PosMethod) =>
    sum(payments.filter((p) => p.method === m), (p) => p.amount_cents) - sum(refunds.filter((r) => r.method === m), (r) => r.paid_out_cents);
  return {
    date: day,
    today: localDate(now, tz),
    summary: {
      sales: orders.length,
      taken_cents: sum(orders, (o) => o.paid_cents),
      refunded_cents: sum(refunds, (r) => r.paid_out_cents),
      gst_cents: sum(orders, (o) => o.gst_cents) - sum(refunds, (r) => r.gst_cents),
      cash_cents: by("cash"),
      card_cents: by("external_card") + by("reader_card"),
      /** The part of card_cents taken on WHA card readers, and WHA's fee for it. */
      reader_cents: by("reader_card"),
      reader_fee_cents: sum(payments, (p) => p.stripe?.fee_cents ?? 0),
    },
    items: orders.map((o) => orderView(o, tz)),
  };
}
export type PosDay = Awaited<ReturnType<typeof posDay>>;
export type PosCatalog = Awaited<ReturnType<typeof posCatalog>>;
export type PosBooking = Awaited<ReturnType<typeof posBookings>>[number];
export type PosProductItem = ReturnType<typeof productItem>;
