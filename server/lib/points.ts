import mongoose from "mongoose";
import PointsEntry from "@/server/models/PointsEntry.model";
import Booking from "@/server/models/Booking.model";
import Event from "@/server/models/Event.model";
import { EventTicketPurchase } from "@/server/models/EventTicketPurchase.model";
import { notifyUser } from "./notify";
import { DEAD_BOOKING_STATUSES } from "./availableSlots";
import logger from "@/lib/logger";

// Reward points, as the app explains them: 1 point back per A$1 paid (it
// lands after the booking or event), 50 points for a first review of a place
// you've been to, and 100 points = A$1 off a booking or tickets. WHA pays for
// points used, so the business still gets its full price.

export const POINT_VALUE_AUD = 0.01;
export const REVIEW_POINTS = 50;
export const pointsForPaid = (aud: number) => Math.max(0, Math.floor(aud + 1e-9));

const oid = (id: string) => new mongoose.Types.ObjectId(id);

export async function pointsSummary(userId: string, now = new Date()) {
  const rows = await PointsEntry.aggregate([
    { $match: { user_id: oid(userId), status: { $in: ["active", "held", "spent"] } } },
    {
      $group: {
        _id: null,
        landed: { $sum: { $cond: [{ $and: [{ $eq: ["$kind", "earn"] }, { $lte: ["$lands_at", now] }] }, "$pts", 0] } },
        pending: { $sum: { $cond: [{ $and: [{ $eq: ["$kind", "earn"] }, { $gt: ["$lands_at", now] }] }, "$pts", 0] } },
        spent: { $sum: { $cond: [{ $eq: ["$kind", "spend"] }, "$pts", 0] } },
      },
    },
  ]);
  const r = rows[0] ?? { landed: 0, pending: 0, spent: 0 };
  return { balance: Math.max(0, r.landed - r.spent), pending: r.pending };
}

export type EarnInput = { pts: number; title: string; sub?: string | null; source_type: string; source_id: string; lands_at: Date };

/** Add points (once per source). Never throws. */
export async function earnPoints(userId: string, e: EarnInput): Promise<number> {
  if (!(e.pts >= 1) || !mongoose.isValidObjectId(userId)) return 0;
  try {
    await PointsEntry.create({ user_id: oid(userId), kind: "earn", status: "active", ...e, pts: Math.floor(e.pts), sub: e.sub ?? null });
    return Math.floor(e.pts);
  } catch (err: any) {
    if (err?.code !== 11000) logger.error({ err, userId, source: e.source_id }, "Failed to add points");
    return 0;
  }
}

/** Take back points earned from something cancelled. */
export async function voidEarned(sourceType: string, sourceId: string) {
  await PointsEntry.updateMany({ kind: "earn", source_type: sourceType, source_id: sourceId, status: "active" }, { $set: { status: "void" } });
}

/**
 * Hold points against a payment. Returns the entry id, or null when the
 * balance isn't enough (checked again after writing, so two checkouts at once
 * can't spend the same points).
 */
export async function holdPoints(
  userId: string,
  pts: number,
  info: { title: string; sub?: string | null; source_type: string; source_id: string },
): Promise<string | null> {
  if (!(pts >= 1)) return null;
  const before = await pointsSummary(userId);
  if (before.balance < pts) return null;
  const entry = await PointsEntry.create({
    user_id: oid(userId),
    kind: "spend",
    status: "held",
    pts: Math.floor(pts),
    title: info.title,
    sub: info.sub ?? null,
    source_type: info.source_type,
    source_id: info.source_id,
    lands_at: new Date(),
  });
  const after = await PointsEntry.aggregate([
    { $match: { user_id: oid(userId), status: { $in: ["active", "held", "spent"] } } },
    {
      $group: {
        _id: null,
        landed: { $sum: { $cond: [{ $and: [{ $eq: ["$kind", "earn"] }, { $lte: ["$lands_at", new Date()] }] }, "$pts", 0] } },
        spent: { $sum: { $cond: [{ $eq: ["$kind", "spend"] }, "$pts", 0] } },
      },
    },
  ]);
  if ((after[0]?.landed ?? 0) - (after[0]?.spent ?? 0) < 0) {
    await PointsEntry.deleteOne({ _id: entry._id });
    return null;
  }
  return String(entry._id);
}

export async function setSpend(entryId: string | null | undefined, status: "spent" | "released", paymentIntentId?: string | null) {
  if (!entryId || !mongoose.isValidObjectId(entryId)) return;
  await PointsEntry.updateOne(
    { _id: entryId, kind: "spend", status: { $in: ["held", "spent"] } },
    { $set: { status, ...(paymentIntentId ? { payment_intent_id: paymentIntentId } : {}) } },
  );
}

/** Give back points that paid for something refunded (usable straight away). */
export async function returnPoints(userId: string, pts: number, sourceId: string, title: string) {
  return earnPoints(userId, { pts, title: `Returned: ${title}`, sub: "Points from a refund", source_type: "refund", source_id: sourceId, lands_at: new Date() });
}

/** The app's history: earned (landed), pending, used. */
export async function pointsHistory(userId: string, now = new Date()) {
  const rows = await PointsEntry.find({ user_id: oid(userId), status: { $in: ["active", "held", "spent"] } })
    .sort({ created_at: -1 })
    .limit(200)
    .lean<any[]>();
  return rows.map((r) => ({
    id: String(r._id),
    kind: r.kind === "spend" ? "used" : new Date(r.lands_at) > now ? "pending" : "earned",
    pts: r.kind === "spend" ? -r.pts : r.pts,
    title: r.title,
    sub: r.sub ?? null,
    date: new Date(r.kind === "earn" && new Date(r.lands_at) <= now ? r.lands_at : r.created_at).toISOString(),
    lands_at: r.kind === "earn" ? new Date(r.lands_at).toISOString() : null,
  }));
}

/** 50 points for a first review of a place the person has booked or had tickets with. */
export async function awardReviewPoints(userId: string, businessId: string, businessName: string): Promise<number> {
  try {
    const now = new Date();
    const booked = await Booking.exists({
      user_id: oid(userId),
      business_id: businessId,
      status: { $nin: DEAD_BOOKING_STATUSES },
      end_time: { $lte: now },
    });
    let eligible = !!booked;
    if (!eligible) {
      const events = await Event.find({ user: businessId }).select("_id").limit(500).lean<any[]>();
      eligible = !!(await EventTicketPurchase.exists({ user: oid(userId), event: { $in: events.map((e) => e._id) } }));
    }
    if (!eligible) return 0;
    return earnPoints(userId, { pts: REVIEW_POINTS, title: `Review of ${businessName}`, sub: "Thanks for helping others choose", source_type: "review", source_id: businessId, lands_at: now });
  } catch (err) {
    logger.error({ err, userId, businessId }, "Failed to award review points");
    return 0;
  }
}

/** "N points landed" once points become usable (scheduled job). */
export async function pointsLandedNotices(now: Date): Promise<number> {
  const due = await PointsEntry.find({
    kind: "earn",
    status: "active",
    landed_notified: false,
    source_type: { $in: ["booking", "ticket"] },
    lands_at: { $lte: now, $gt: new Date(now.getTime() - 30 * 86_400_000) },
  })
    .sort({ lands_at: 1 })
    .limit(500)
    .lean<any[]>();
  const byUser = new Map<string, any[]>();
  for (const e of due) byUser.set(String(e.user_id), [...(byUser.get(String(e.user_id)) ?? []), e]);
  let sent = 0;
  for (const [userId, entries] of byUser) {
    const marked = await PointsEntry.updateMany({ _id: { $in: entries.map((e) => e._id) }, landed_notified: false }, { $set: { landed_notified: true } });
    if (!marked.modifiedCount) continue;
    const total = entries.reduce((n, e) => n + e.pts, 0);
    const { balance } = await pointsSummary(userId, now);
    const from = entries.length === 1 ? `From ${entries[0].title}` : `From ${entries[0].title} and ${entries.length - 1} more`;
    if (
      await notifyUser(userId, {
        kind: "points_landed",
        title: `${total} points landed`,
        body: `${from}. You now have ${balance.toLocaleString("en-AU")} points.`,
        href: "/rewards",
        dedupe_key: `points_landed:${entries[0]._id}`,
      })
    )
      sent++;
  }
  return sent;
}

// ── Points on tickets (app checkout) ───────────────────────────────────────

/** Link held points to the ticket payment they're for. */
export async function attachTicketPoints(entryId: string, paymentIntentId: string) {
  await PointsEntry.updateOne({ _id: entryId, kind: "spend", status: "held" }, { $set: { payment_intent_id: paymentIntentId } });
}

/** Free points held for a ticket payment that won't happen (only the given person's, when named). */
export async function releaseTicketPoints(paymentIntentId: string | null, entryId?: string | null, userId?: string | null) {
  if (!paymentIntentId && !entryId) return;
  await PointsEntry.updateMany(
    {
      kind: "spend",
      status: "held",
      source_type: "ticket",
      ...(paymentIntentId ? { payment_intent_id: paymentIntentId } : {}),
      ...(entryId && mongoose.isValidObjectId(entryId) ? { _id: entryId } : {}),
      ...(userId && mongoose.isValidObjectId(userId) ? { user_id: oid(userId) } : {}),
    },
    { $set: { status: "released" } },
  );
}

/** The ticket payment went through: its points are spent. */
export async function spendTicketPoints(paymentIntentId: string) {
  await PointsEntry.updateMany({ kind: "spend", status: "held", source_type: "ticket", payment_intent_id: paymentIntentId }, { $set: { status: "spent" } });
}

/**
 * Scheduled: points held for ticket payments over an hour ago. Paid ones are
 * spent (the purchase is finished by the webhook if the app didn't); the rest
 * come back.
 */
export async function settleStaleTicketPoints(now: Date, paymentStatus: (piId: string) => Promise<string | null>): Promise<number> {
  const stale = await PointsEntry.find({ kind: "spend", status: "held", source_type: "ticket", created_at: { $lt: new Date(now.getTime() - 3_600_000) } })
    .limit(200)
    .lean<any[]>();
  let n = 0;
  for (const e of stale) {
    const status = e.payment_intent_id ? await paymentStatus(e.payment_intent_id).catch(() => null) : "none";
    if (status === null) continue;
    await PointsEntry.updateOne({ _id: e._id, status: "held" }, { $set: { status: status === "succeeded" ? "spent" : "released" } });
    n++;
  }
  return n;
}

// ── Admin console (super-admin rewards section) ────────────────────────────

/** `source_type` of an entry an admin wrote by hand. */
export const ADJUSTMENT_SOURCE = "adjustment";
/** Most points one adjustment can move (A$1,000): a guard against typos. */
export const MAX_ADJUSTMENT_POINTS = 100_000;

export type AdjustResult =
  | { ok: true; entry_id: string; balance: number; pending: number }
  | { ok: false; code: "INVALID" | "INSUFFICIENT_BALANCE"; balance: number };

/**
 * An admin adds (pts > 0) or removes (pts < 0) points for one person. Added
 * points are an earn that is usable straight away; removed points are a spend
 * that is already spent, taken through holdPoints so a removal can never push
 * the balance below zero, even against a checkout at the same moment. The
 * reason and the admin stay on the entry (note, adjusted_by) and are not shown
 * to the customer, whose history reads "Points added/removed by WHA".
 */
export async function adjustPoints(userId: string, pts: number, by: { admin_id: string; reason: string }): Promise<AdjustResult> {
  const size = Math.abs(pts);
  if (!Number.isInteger(pts) || pts === 0 || size > MAX_ADJUSTMENT_POINTS || !mongoose.isValidObjectId(userId) || !mongoose.isValidObjectId(by.admin_id)) {
    return { ok: false, code: "INVALID", balance: 0 };
  }
  const audit = { adjusted_by: oid(by.admin_id), note: by.reason.slice(0, 200) };
  // A fresh id per adjustment: the ledger allows one entry per source.
  const sourceId = String(new mongoose.Types.ObjectId());
  const sub = "Adjustment by the WHA team";
  let entryId: string;
  if (pts > 0) {
    const entry = await PointsEntry.create({
      user_id: oid(userId),
      kind: "earn",
      status: "active",
      pts: size,
      title: "Points added by WHA",
      sub,
      source_type: ADJUSTMENT_SOURCE,
      source_id: sourceId,
      lands_at: new Date(),
      // Nothing to announce later: these are usable now.
      landed_notified: true,
      ...audit,
    });
    entryId = String(entry._id);
  } else {
    const held = await holdPoints(userId, size, { title: "Points removed by WHA", sub, source_type: ADJUSTMENT_SOURCE, source_id: sourceId });
    if (!held) return { ok: false, code: "INSUFFICIENT_BALANCE", balance: (await pointsSummary(userId)).balance };
    try {
      await PointsEntry.updateOne({ _id: held, kind: "spend", status: "held" }, { $set: { status: "spent", ...audit } });
    } catch (err) {
      // Don't leave points held with no record of who took them.
      await PointsEntry.deleteOne({ _id: held, status: "held" }).catch(() => null);
      throw err;
    }
    entryId = held;
  }
  const after = await pointsSummary(userId);
  return { ok: true, entry_id: entryId, balance: after.balance, pending: after.pending };
}

/**
 * Totals over the whole ledger, by the same rules as pointsSummary: only
 * active, held and spent entries count (void earns and released spends never
 * happened), and what is owed is each person's own balance, never negative.
 */
export async function ledgerTotals(now = new Date()) {
  const rows = await PointsEntry.aggregate([
    { $match: { status: { $in: ["active", "held", "spent"] } } },
    {
      $group: {
        _id: "$user_id",
        landed: { $sum: { $cond: [{ $and: [{ $eq: ["$kind", "earn"] }, { $lte: ["$lands_at", now] }] }, "$pts", 0] } },
        pending: { $sum: { $cond: [{ $and: [{ $eq: ["$kind", "earn"] }, { $gt: ["$lands_at", now] }] }, "$pts", 0] } },
        spent: { $sum: { $cond: [{ $eq: ["$kind", "spend"] }, "$pts", 0] } },
      },
    },
    { $project: { landed: 1, pending: 1, spent: 1, balance: { $max: [0, { $subtract: ["$landed", "$spent"] }] } } },
    {
      $group: {
        _id: null,
        issued: { $sum: "$landed" },
        pending: { $sum: "$pending" },
        spent: { $sum: "$spent" },
        outstanding: { $sum: "$balance" },
        holders: { $sum: { $cond: [{ $gt: ["$balance", 0] }, 1, 0] } },
      },
    },
  ]);
  const r = rows[0] ?? { issued: 0, pending: 0, spent: 0, outstanding: 0, holders: 0 };
  return {
    issued: r.issued as number,
    spent: r.spent as number,
    pending: r.pending as number,
    outstanding: r.outstanding as number,
    outstanding_value: Math.round(r.outstanding * POINT_VALUE_AUD * 100) / 100,
    holders: r.holders as number,
  };
}
