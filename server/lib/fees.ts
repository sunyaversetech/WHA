import FeeOverride from "@/server/models/FeeOverride.model";

// Special WHA fee rates (FeeOverride). The default rate is WHA_FEE_PERCENT in
// server/lib/payouts.ts; this file only answers "does this business have a
// special rate at this moment?". It imports nothing from payouts.ts, so
// payouts.ts can use it without a circular import.

/** The highest special rate an admin may set, as a fraction (20%). */
export const MAX_OVERRIDE_RATE = 0.2;

/** A rate fraction as a percent with at most two decimals: 0.035 → 3.5. */
export const rateToPercent = (rate: number) => Math.round(rate * 10000) / 100;

/** Mongo filter: overrides in force at `at`. */
export function inForceAt(at: Date) {
  return {
    starts_at: { $lte: at },
    $and: [{ $or: [{ ends_at: null }, { ends_at: { $gt: at } }] }, { $or: [{ ended_at: null }, { ended_at: { $gt: at } }] }],
  };
}

/**
 * The special fee percent for a business at a moment, or null when it has
 * none and the default applies. One query. Callers must have connected to
 * the database first.
 */
export async function overridePercentFor(businessId: string, at: Date): Promise<number | null> {
  const row = await FeeOverride.findOne({ business_id: String(businessId), ...inForceAt(at) })
    .sort({ starts_at: -1 })
    .select("rate")
    .lean<{ rate?: number } | null>();
  const rate = row?.rate;
  if (typeof rate !== "number" || !Number.isFinite(rate) || rate < 0 || rate > MAX_OVERRIDE_RATE) return null;
  return rateToPercent(rate);
}

export type OverrideStatus = "scheduled" | "active" | "ended";

export function overrideStatus(o: { starts_at: Date; ends_at?: Date | null; ended_at?: Date | null }, now: Date): OverrideStatus {
  if (o.ended_at && new Date(o.ended_at) <= now) return "ended";
  if (o.ends_at && new Date(o.ends_at) <= now) return "ended";
  return new Date(o.starts_at) > now ? "scheduled" : "active";
}
