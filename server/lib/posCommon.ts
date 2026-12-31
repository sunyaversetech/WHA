import type { AuthUser } from "./authUser";

// Shared by the register's server code (pos.ts, posShifts.ts, posStock.ts).

export type PosFail = { ok: false; status: number; code: string; message: string; field?: string };
export const fail = (status: number, code: string, message: string, field?: string): PosFail => ({ ok: false, status, code, message, field });
export const bad = (field: string, message: string) => fail(400, "VALIDATION_ERROR", message, field);

/** Idempotency keys made by the screen. */
export const KEY = /^[A-Za-z0-9-]{16,64}$/;
export const MAX_UNIT = 10_000_000; // A$100,000
export const MAX_STOCK = 1_000_000;

export const isId = (v: unknown): v is string => typeof v === "string" && /^[a-f0-9]{24}$/i.test(v);
export const isCents = (v: unknown, max = MAX_UNIT): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= max;
export const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
export const personName = (p: AuthUser) => p.name || [p.first_name, p.last_name].filter(Boolean).join(" ") || p.email;

export const productItem = (p: any) => ({
  id: String(p._id),
  name: p.name as string,
  category: (p.category ?? "") as string,
  price_cents: p.price_cents as number,
  gst_free: !!p.gst_free,
  /** null: not tracked. Can go below zero (see posStock.ts). */
  stock: (p.stock ?? null) as number | null,
  low_stock_at: (p.low_stock_at ?? null) as number | null,
});
