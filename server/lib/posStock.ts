import PosProduct from "@/server/models/PosProduct.model";
import PosStockMove, { type StockKind } from "@/server/models/PosStockMove.model";
import type { AuthUser } from "./authUser";
import { businessTz } from "./bizBookings";
import { fmtTime, localDate } from "./feedTime";
import { MAX_STOCK, bad, fail, isId, KEY, personName, productItem, text, type PosFail } from "./posCommon";
import logger from "@/lib/logger";

// Stock of register products. A product with `stock: null` isn't tracked.
// Selling never stops at zero: the item is in the customer's hand, so the
// count is what's wrong. It goes below zero until someone recounts.

type Change = { key: string; kind: StockKind; quantity: number; person: AuthUser; order_id?: unknown; note?: string | null };

/** Make one stock change, once per key. "skipped" when the product isn't tracked. */
export async function moveStock(businessId: string, productId: string, c: Change): Promise<"done" | "repeat" | "skipped"> {
  await PosStockMove.init(); // the unique index is what stops double changes
  let move: any;
  try {
    move = await PosStockMove.create({
      business_id: businessId,
      product_id: productId,
      key: c.key,
      kind: c.kind,
      order_id: c.order_id ?? null,
      note: c.note ?? null,
      by_id: c.person.id,
      by_name: personName(c.person),
    });
  } catch (err: any) {
    if (err?.code === 11000) return "repeat";
    throw err;
  }
  const counting = c.kind === "count";
  const delta = c.kind === "sale" || c.kind === "removed" ? -c.quantity : c.quantity;
  try {
    const before = await PosProduct.findOneAndUpdate(
      { _id: productId, business_id: businessId, ...(counting ? { is_active: true } : { stock: { $ne: null } }) },
      counting ? { $set: { stock: c.quantity } } : { $inc: { stock: delta } },
      { returnDocument: "before" },
    ).lean<any>();
    if (!before) {
      await PosStockMove.deleteOne({ _id: move._id });
      return "skipped";
    }
    const was = before.stock ?? 0;
    const after = counting ? c.quantity : was + delta;
    await PosStockMove.updateOne({ _id: move._id }, { $set: { change: after - was, after } });
    return "done";
  } catch (err) {
    await PosStockMove.deleteOne({ _id: move._id, after: null }).catch(() => null);
    throw err;
  }
}

/** Stock for a sale or refund that is already recorded: a problem here is logged, never shown as a failed sale. */
export async function moveOrderStock(businessId: string, kind: "sale" | "refund", keyBase: string, orderId: unknown, items: { product_id: string; quantity: number }[], person: AuthUser) {
  for (const i of items) {
    try {
      await moveStock(businessId, i.product_id, { key: `${keyBase}:${i.product_id}`, kind, quantity: i.quantity, person, order_id: orderId });
    } catch (err) {
      logger.error({ err, orderId: String(orderId), productId: i.product_id }, "Could not update stock for a register sale");
    }
  }
}

/** Stock changed by hand: { key, kind: "received" | "removed" | "count", quantity, note? }. A count also starts tracking. */
export async function adjustStock(businessId: string, productId: string, person: AuthUser, body: any): Promise<{ ok: true; product: ReturnType<typeof productItem> } | PosFail> {
  if (!body || typeof body !== "object") return bad("body", "Send a JSON body");
  if (typeof body.key !== "string" || !KEY.test(body.key)) return bad("key", "key is required");
  if (!["received", "removed", "count"].includes(body.kind)) return bad("kind", "kind must be received, removed or count");
  const q = body.quantity;
  if (!Number.isInteger(q) || q < (body.kind === "count" ? 0 : 1) || q > MAX_STOCK) return bad("quantity", "Enter a whole number");
  const find = () => PosProduct.findOne({ _id: productId, business_id: businessId, is_active: true }).lean<any>();
  const missing = fail(404, "PRODUCT_NOT_FOUND", "Product not found");
  if (!isId(productId) || !(await find())) return missing;
  const done = await moveStock(businessId, productId, { key: body.key, kind: body.kind, quantity: q, person, note: text(body.note, 120) || null });
  if (done === "skipped") return fail(409, "STOCK_NOT_TRACKED", "Count this product first to start tracking its stock.");
  const p = await find();
  return p ? { ok: true, product: productItem(p) } : missing;
}

/** The product's last 50 stock changes, newest first. */
export async function stockHistory(business: any, productId: string) {
  if (!isId(productId)) return [];
  const tz = businessTz(business);
  const rows = await PosStockMove.find({ business_id: String(business._id), product_id: productId, after: { $ne: null } }).sort({ created_at: -1, _id: -1 }).limit(50).lean<any[]>();
  return rows.map((m) => ({
    id: String(m._id),
    kind: m.kind as StockKind,
    change: m.change as number,
    after: m.after as number,
    note: (m.note ?? null) as string | null,
    by_name: (m.by_name ?? null) as string | null,
    date: localDate(new Date(m.created_at), tz),
    time_text: fmtTime(new Date(m.created_at), tz),
  }));
}
export type StockMove = Awaited<ReturnType<typeof stockHistory>>[number];
