// Money maths for the register (/dashboard/pos). Used by the screen and the
// server, so both always agree. Everything is whole cents: no fractions, no
// floating-point dollars. Prices include GST.

export type PosDiscount = { type: "percent" | "amount"; value: number };

export type PosTotalsLine = { unit_cents: number; quantity: number; gst_free: boolean };

export type PosTotals = {
  subtotal_cents: number;
  discount_cents: number;
  /** After the discount, before cash rounding. */
  total_cents: number;
  gst_cents: number;
  /** Each line's share after the discount, in line order; adds up to total_cents. */
  net_cents: number[];
};

export const toCents = (aud: number) => Math.round((Number(aud) || 0) * 100);
export const toDollars = (cents: number) => Math.round(cents) / 100;

/** Cash is settled to the nearest 5 cents (1c and 2c round down, 3c and 4c up). */
export const roundCash = (cents: number) => Math.round(cents / 5) * 5;

/**
 * Totals of a sale. A percent discount's value is a percentage (0 to 100); an
 * amount discount's value is cents. The discount is spread over the lines in
 * proportion to their price, so GST is right when only some items carry it.
 */
export function posTotals(lines: PosTotalsLine[], discount: PosDiscount | null, gstRegistered: boolean): PosTotals {
  const gross = lines.map((l) => l.unit_cents * l.quantity);
  const subtotal = gross.reduce((n, v) => n + v, 0);
  const wanted = !discount ? 0 : discount.type === "percent" ? Math.round((subtotal * discount.value) / 100) : Math.round(discount.value);
  const off = Math.max(0, Math.min(subtotal, wanted));

  // Whole cents each, then the leftover cents to the largest remainders.
  const shares = gross.map((g) => (subtotal ? (g * off) / subtotal : 0));
  const cut = shares.map(Math.floor);
  let left = off - cut.reduce((n, v) => n + v, 0);
  const order = shares.map((s, i) => ({ i, rest: s - Math.floor(s) })).sort((a, b) => b.rest - a.rest || a.i - b.i);
  for (const { i } of order) {
    if (left <= 0) break;
    if (cut[i] < gross[i]) {
      cut[i]++;
      left--;
    }
  }
  const net = gross.map((g, i) => g - cut[i]);
  const taxable = net.reduce((n, v, i) => n + (lines[i].gst_free ? 0 : v), 0);
  return {
    subtotal_cents: subtotal,
    discount_cents: off,
    total_cents: subtotal - off,
    gst_cents: gstRegistered ? Math.round(taxable / 11) : 0,
    net_cents: net,
  };
}

/** What is left to pay in cash after the other payments, and the rounding that makes. */
export function cashDue(totalCents: number, otherCents: number) {
  const exact = Math.max(0, totalCents - otherCents);
  const due = roundCash(exact);
  return { due, rounding: due - exact };
}

/** The GST inside a refund, given what was refunded before; a full refund returns all of it. */
export function refundGst(gstCents: number, paidCents: number, before: number, amount: number) {
  if (paidCents <= 0) return 0;
  const upTo = (n: number) => Math.round((gstCents * n) / paidCents);
  return upTo(before + amount) - upTo(before);
}

/** "12.5", "$12.50" or "1,200" as cents; null when it isn't an amount of money. */
export function parseMoney(text: string): number | null {
  const s = text.trim().replace(/^A?\$/, "").replace(/,/g, "");
  if (!/^\d{1,7}(\.\d{0,2})?$/.test(s) && !/^\.\d{1,2}$/.test(s)) return null;
  const [d, c = ""] = s.split(".");
  return Number(d || 0) * 100 + Number(c.padEnd(2, "0"));
}
