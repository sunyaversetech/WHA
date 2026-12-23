import * as crypto from "crypto";
import mongoose from "mongoose";
import { Deal } from "@/server/models/DealSchema.model";
import { Redemption } from "@/server/models/CouponCodeRedemtion.model";
import Business from "@/server/models/Business.model";
import User from "@/server/models/Auth.model";
import Event from "@/server/models/Event.model";
import { EventTicketPurchase } from "@/server/models/EventTicketPurchase.model";
import { EventRedemption } from "@/server/models/EventCodeRemtion.model";
import { isPubliclyVisible } from "./businessSetup";
import { auTimeZone } from "./feedTime";

// Deals in the app: claiming one for a code, the person's claimed deals, and
// the business's scanner for deal codes and event tickets. Codes and fields
// are the website's, so either side can redeem what the other made.

const DEFAULT_TZ = "Australia/Sydney";
/** "Ends soon" inside this window, and when the reminder goes out. */
export const ENDING_SOON_HOURS = 48;

/** A deal's money (deal.price > 0) is paid on purchase; these are claimed free. */
export const isFreeDeal = (deal: any) => !(Number(deal?.price) > 0);

/** The coupon's big and small text: "20%" "off", "A$45" "deal", "FREE" "Trial". */
export function dealBadge(deal: any): { big: string; small: string } {
  const pct = Number(deal?.discount_percentage) || 0;
  if (pct > 0) return { big: `${pct}%`, small: "off" };
  const price = Number(deal?.price) || 0;
  if (price > 0) return { big: `A$${price % 1 ? price.toFixed(2) : price}`, small: "deal" };
  const forWhat = typeof deal?.deals_for === "string" ? deal.deals_for.trim() : "";
  return { big: "FREE", small: forWhat && forWhat.length <= 12 ? forWhat : "deal" };
}

const day = (at: Date, tz: string) => new Intl.DateTimeFormat("en-AU", { timeZone: tz, day: "numeric", month: "short" }).format(at);
const dayTime = (at: Date, tz: string) =>
  new Intl.DateTimeFormat("en-AU", { timeZone: tz, day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true })
    .format(at)
    .replace(/\s?([ap])\.?m\.?/i, (_m, x) => ` ${x.toLowerCase()}m`);

export type MyDealStatus = "active" | "used" | "expired";

export function myDealItem(r: any, deal: any, business: any, now = new Date()) {
  const tz = auTimeZone(business?.latitude, business?.longitude) ?? DEFAULT_TZ;
  const ends = deal?.valid_till ? new Date(deal.valid_till) : null;
  const status: MyDealStatus = r.status === "verified" ? "used" : ends && ends < now ? "expired" : "active";
  const note =
    status === "used"
      ? `Redeemed ${day(new Date(r.verifiedAt ?? r.updatedAt ?? now), tz)}`
      : status === "expired"
        ? `Expired ${day(ends!, tz)}`
        : ends
          ? `Ends ${day(ends, tz)}`
          : "No end date";
  return {
    id: String(r._id),
    deal_id: String(r.deal),
    status,
    ...dealBadge(deal),
    title: deal?.title ?? "Deal",
    terms: deal?.terms_for_the_deal ?? null,
    business: business ? { id: String(business._id), name: business.business_name, slug: business.slug ?? null, image: business.image ?? null } : null,
    image: deal?.image ?? null,
    note,
    ends_at: ends ? ends.toISOString() : null,
    ends_soon: status === "active" && !!ends && ends.getTime() - now.getTime() < ENDING_SOON_HOURS * 3_600_000,
    code: r.uniqueKeys?.[0] ?? null,
    codes: r.uniqueKeys ?? [],
    redeemed_at: r.verifiedAt ? new Date(r.verifiedAt).toISOString() : null,
  };
}

export async function myDeals(userId: string, now = new Date()) {
  const claims = await Redemption.find({ user: userId }).sort({ createdAt: -1 }).limit(200).lean<any[]>();
  const [deals, businesses] = await Promise.all([
    Deal.find({ _id: { $in: claims.map((c) => c.deal) } }).lean<any[]>(),
    Business.find({ _id: { $in: claims.map((c) => c.business) } }).select("business_name slug image latitude longitude").lean<any[]>(),
  ]);
  const dealOf = new Map(deals.map((d) => [String(d._id), d]));
  const bizOf = new Map(businesses.map((b) => [String(b._id), b]));
  return claims.map((c) => myDealItem(c, dealOf.get(String(c.deal)), bizOf.get(String(c.business)), now));
}

export type ClaimResult =
  | { ok: true; created: boolean; item: ReturnType<typeof myDealItem>; deal: any; business: any }
  | { ok: false; status: number; code: string; message: string };

/** Claim a free deal for a code. One per person; a repeat returns the same code. */
export async function claimDeal(userId: string, dealId: string, now = new Date()): Promise<ClaimResult> {
  if (!mongoose.isValidObjectId(dealId)) return { ok: false, status: 404, code: "DEAL_NOT_FOUND", message: "Deal not found" };
  const deal: any = await Deal.findById(dealId).lean();
  const business: any = deal?.user
    ? await Business.findById(deal.user).select("business_name slug image latitude longitude status verification isblocked deletedAt").lean()
    : null;
  if (!deal || !business || !isPubliclyVisible(business) || business.isblocked || business.deletedAt) {
    return { ok: false, status: 404, code: "DEAL_NOT_FOUND", message: "Deal not found" };
  }
  const existing: any = await Redemption.findOne({ deal: deal._id, user: userId }).lean();
  if (existing) return { ok: true, created: false, item: myDealItem(existing, deal, business, now), deal, business };
  if (deal.valid_till && new Date(deal.valid_till) < now) return { ok: false, status: 409, code: "DEAL_EXPIRED", message: "This deal has ended" };
  if (!isFreeDeal(deal)) {
    return { ok: false, status: 409, code: "PAYMENT_REQUIRED", message: "This deal is bought, not claimed. It can't be bought in the app yet." };
  }
  // Take a place first so two claims can't both get the last one.
  const taken = await Deal.findOneAndUpdate(
    { _id: deal._id, $expr: { $lt: [{ $ifNull: ["$current_redemptions", 0] }, { $toDouble: "$max_redemptions" }] } },
    { $inc: { current_redemptions: 1 } },
  ).lean();
  if (!taken) return { ok: false, status: 409, code: "DEAL_SOLD_OUT", message: "All of these have been claimed" };
  try {
    const created = await Redemption.create({
      deal: deal._id,
      user: userId,
      business: deal.user,
      uniqueKeys: [`WHA-DEAL-${crypto.randomBytes(4).toString("hex").toUpperCase()}`],
    });
    return { ok: true, created: true, item: myDealItem(created.toObject(), deal, business, now), deal, business };
  } catch (err) {
    await Deal.updateOne({ _id: deal._id }, { $inc: { current_redemptions: -1 } });
    throw err;
  }
}

// ── Scanning ────────────────────────────────────────────────────────────────

export type ScanView = {
  kind: "deal" | "ticket" | "registration";
  /** The app's result: "deal" / "ticket" can be redeemed; "used" / "tused" already were; "other" belongs elsewhere. */
  result: "deal" | "ticket" | "used" | "tused" | "other" | "expired" | "refunded";
  ok: boolean;
  title: string;
  status: string | null;
  status_sub: string | null;
  rows: [string, string][];
  action: string | null;
};

const shortName = (u: any) => {
  const parts = String(u?.name || [u?.first_name, u?.last_name].filter(Boolean).join(" ") || "").trim().split(/\s+/);
  return parts[0] ? `${parts[0]}${parts[1] ? ` ${parts[1][0].toUpperCase()}.` : ""}` : "Customer";
};

/** A code as typed or scanned: trimmed, and taken out of a link if it's in one. */
export function normaliseCode(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  let c = raw.trim();
  const inLink = /[?&]code=([A-Za-z0-9-]{4,40})/.exec(c);
  if (inLink) c = inLink[1];
  return /^[A-Za-z0-9-]{4,40}$/.test(c) ? c : null;
}

const exact = (code: string) => new RegExp(`^${code.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i");

type Found =
  | { kind: "deal"; doc: any }
  | { kind: "ticket"; doc: any; key: string | null }
  | { kind: "registration"; doc: any }
  | null;

async function find(code: string): Promise<Found> {
  const re = exact(code);
  const deal = await Redemption.findOne({ uniqueKeys: re }).lean<any>();
  if (deal) return { kind: "deal", doc: deal };
  const reg = await EventRedemption.findOne({ uniqueKey: re }).lean<any>();
  if (reg) return { kind: "registration", doc: reg };
  const byKey = await EventTicketPurchase.findOne({ uniqueKeys: re }).lean<any>();
  if (byKey) return { kind: "ticket", doc: byKey, key: byKey.uniqueKeys.find((k: string) => re.test(k)) ?? code };
  // The order number checks in every ticket on it that isn't in yet.
  const byOrder = await EventTicketPurchase.findOne({ invoiceNumber: re }).lean<any>();
  if (byOrder) return { kind: "ticket", doc: byOrder, key: null };
  return null;
}

async function view(found: Exclude<Found, null>, businessId: string, now: Date): Promise<ScanView> {
  const doc = found.doc;
  const owner = String(doc.business);
  const [user, ownerBiz]: any[] = await Promise.all([
    User.findById(doc.user).select("name first_name last_name").lean(),
    owner === businessId ? null : Business.findById(owner).select("business_name").lean(),
  ]);
  const biz: any = await Business.findById(businessId).select("latitude longitude").lean();
  const tz = auTimeZone(biz?.latitude, biz?.longitude) ?? DEFAULT_TZ;

  if (found.kind === "deal") {
    const deal: any = await Deal.findById(doc.deal).select("title valid_till").lean();
    const code = doc.uniqueKeys?.[0] ?? "";
    if (ownerBiz || owner !== businessId) {
      return { kind: "deal", result: "other", ok: false, title: "Not for this business", status: "Can't redeem here", status_sub: `This code belongs to ${ownerBiz?.business_name ?? "another business"}.`, rows: [["Deal", deal?.title ?? "Deal"], ["Code", code]], action: null };
    }
    const rows: [string, string][] = [["Customer", shortName(user)], ["Deal", deal?.title ?? "Deal"], ["Code", code]];
    if (doc.status === "verified") {
      const by: any = doc.verifiedBy ? await User.findById(doc.verifiedBy).select("name first_name last_name").lean() : null;
      const when = doc.verifiedAt ? `Redeemed ${dayTime(new Date(doc.verifiedAt), tz)}` : "Redeemed";
      return { kind: "deal", result: "used", ok: false, title: "Deal", status: "Already used", status_sub: by ? `${when} by ${shortName(by)}` : when, rows, action: null };
    }
    if (deal?.valid_till && new Date(deal.valid_till) < now) {
      return { kind: "deal", result: "expired", ok: false, title: "Deal", status: "Expired", status_sub: `This deal ended ${day(new Date(deal.valid_till), tz)}.`, rows, action: null };
    }
    if (deal?.valid_till) rows.push(["Ends", day(new Date(deal.valid_till), tz)]);
    return { kind: "deal", result: "deal", ok: true, title: "Deal", status: null, status_sub: null, rows, action: "Redeem deal" };
  }

  const event: any = await Event.findById(doc.event).select("title").lean();
  if (owner !== businessId) {
    return { kind: found.kind, result: "other", ok: false, title: "Not for this business", status: "Can't check in here", status_sub: `This ticket is for ${ownerBiz?.business_name ?? "another business"}.`, rows: [["Event", event?.title ?? "Event"]], action: null };
  }
  if (found.kind === "registration") {
    const rows: [string, string][] = [["Guest", shortName(user)], ["Ticket", "Registration"], ["Event", event?.title ?? "Event"]];
    if (doc.status === "cancelled") {
      return { kind: "registration", result: "refunded", ok: false, title: "Event ticket", status: "Cancelled", status_sub: "This registration was cancelled.", rows, action: null };
    }
    if (doc.status === "verified") {
      return { kind: "registration", result: "tused", ok: false, title: "Event ticket", status: "Already checked in", status_sub: doc.verifiedAt ? `Scanned ${dayTime(new Date(doc.verifiedAt), tz)}` : null, rows, action: null };
    }
    return { kind: "registration", result: "ticket", ok: true, title: "Event ticket", status: null, status_sub: null, rows, action: "Check in 1 guest" };
  }

  const keys: string[] = found.key ? [found.key] : doc.uniqueKeys.filter((k: string) => !doc.verifiedKeys?.includes(k));
  const items = (doc.items ?? []).map((i: any) => ({ name: i.optionName, n: i.uniqueKeys.filter((k: string) => keys.includes(k)).length })).filter((i: any) => i.n);
  const ticketText = (found.key ? (doc.items ?? []).filter((i: any) => i.uniqueKeys.includes(found.key)).map((i: any) => `${i.optionName} × 1`) : items.map((i: any) => `${i.name} × ${i.n}`)).join(", ");
  const rows: [string, string][] = [["Guest", shortName(user)], ["Ticket", ticketText || "—"], ["Event", event?.title ?? "Event"], ["Order", `#${doc.invoiceNumber}`]];
  if (doc.status === "refunded") {
    return { kind: "ticket", result: "refunded", ok: false, title: "Event ticket", status: "Refunded", status_sub: "This order was refunded, so its tickets don't work.", rows, action: null };
  }
  const alreadyIn = found.key ? doc.verifiedKeys?.includes(found.key) : keys.length === 0;
  if (alreadyIn) {
    const stamp = found.key ? doc.verifiedTimestamps?.find((v: any) => v.key === found.key)?.verifiedAt : doc.verifiedAt;
    return { kind: "ticket", result: "tused", ok: false, title: "Event ticket", status: found.key ? "Already checked in" : "Everyone's checked in", status_sub: stamp ? `Scanned ${dayTime(new Date(stamp), tz)}` : null, rows, action: null };
  }
  const n = keys.length;
  return { kind: "ticket", result: "ticket", ok: true, title: "Event ticket", status: null, status_sub: null, rows, action: `Check in ${n} guest${n === 1 ? "" : "s"}` };
}

export type ScanOutcome =
  | { ok: true; view: ScanView; done?: { status: string; sub: string } }
  | { ok: false; status: number; code: string; message: string };

/** Look a code up for a business, and with `redeem` check it in or redeem it. */
export async function scanCode(code: string, businessId: string, personId: string, redeem: boolean, now = new Date()): Promise<ScanOutcome> {
  const found = await find(code);
  if (!found) return { ok: false, status: 404, code: "CODE_NOT_FOUND", message: "We couldn't find this code. Check it and try again." };
  const before = await view(found, businessId, now);
  if (!redeem || !before.ok) return { ok: true, view: before };

  if (found.kind === "deal") {
    const done = await Redemption.findOneAndUpdate(
      { _id: found.doc._id, status: "pending" },
      { $set: { status: "verified", verifiedAt: now, verifiedBy: new mongoose.Types.ObjectId(personId) } },
      { returnDocument: "after" },
    ).lean();
    if (!done) return { ok: true, view: await view({ kind: "deal", doc: await Redemption.findById(found.doc._id).lean() }, businessId, now) };
    return { ok: true, view: await view({ kind: "deal", doc: done }, businessId, now), done: { status: "Deal redeemed", sub: "Apply the discount at the counter. It can't be used again." } };
  }
  if (found.kind === "registration") {
    const done = await EventRedemption.findOneAndUpdate({ _id: found.doc._id, status: "pending" }, { $set: { status: "verified", verifiedAt: now } }, { returnDocument: "after" }).lean();
    const after = done ?? (await EventRedemption.findById(found.doc._id).lean());
    return { ok: true, view: await view({ kind: "registration", doc: after }, businessId, now), ...(done ? { done: { status: "Checked in", sub: "1 guest admitted just now" } } : {}) };
  }

  // Tickets: add each key once, keeping the website's verifiedKeys / verifiedTimestamps.
  const doc = found.doc;
  const keys: string[] = found.key ? [found.key] : doc.uniqueKeys.filter((k: string) => !doc.verifiedKeys?.includes(k));
  let admitted = 0;
  for (const key of keys) {
    const res = await EventTicketPurchase.updateOne(
      { _id: doc._id, verifiedKeys: { $ne: key } },
      { $push: { verifiedKeys: key, verifiedTimestamps: { key, verifiedAt: now } }, $set: { verifiedAt: now } },
    );
    admitted += res.modifiedCount;
  }
  await EventTicketPurchase.updateOne(
    { _id: doc._id, $expr: { $gte: [{ $size: "$verifiedKeys" }, { $size: "$uniqueKeys" }] } },
    { $set: { status: "verified" } },
  );
  const after = await EventTicketPurchase.findById(doc._id).lean<any>();
  const v = await view({ kind: "ticket", doc: after, key: found.key }, businessId, now);
  if (!admitted) return { ok: true, view: v };
  return { ok: true, view: v, done: { status: "Checked in", sub: `${admitted} guest${admitted === 1 ? "" : "s"} admitted just now` } };
}

/** Claimed, unused deals ending within the window, for the reminder job. */
export async function claimsEndingSoon(now: Date, limit: number) {
  const deals = await Deal.find({ valid_till: { $gt: now, $lte: new Date(now.getTime() + ENDING_SOON_HOURS * 3_600_000) } })
    .select("_id title valid_till user")
    .limit(1000)
    .lean<any[]>();
  if (!deals.length) return [];
  const claims = await Redemption.find({ deal: { $in: deals.map((d) => d._id) }, status: "pending", endingNoticeSent: { $ne: true } })
    .limit(limit)
    .lean<any[]>();
  const dealOf = new Map(deals.map((d) => [String(d._id), d]));
  return claims.map((c) => ({ claim: c, deal: dealOf.get(String(c.deal)) }));
}
