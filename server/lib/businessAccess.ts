import mongoose from "mongoose";
import User from "@/server/models/Auth.model";
import Business from "@/server/models/Business.model";
import BusinessMember, { type MemberRole } from "@/server/models/BusinessMember.model";
import type { AuthUser } from "./authUser";

// Shared rules for "which business is this request acting for" and for keeping
// legacy business accounts and their Business records in step.
//
// A legacy business is one migrated from a business account (User with
// category "business"): its Business _id equals the account's _id, and the
// account still carries the same business fields. Until the cleanup phase
// those fields are written to both records (Business is the source of truth),
// so anything still reading the account, and a rollback, see current data.

/** Business fields that also exist, under the same names, on a legacy business account. */
export const LEGACY_BUSINESS_FIELDS = [
  "name",
  "email",
  "business_name",
  "slug",
  "business_type",
  "business_category",
  "phone_number",
  "city",
  "city_name",
  "location",
  "longitude",
  "latitude",
  "geo",
  "community",
  "image",
  "venue_images",
  "portfolio_images",
  "is24_7",
  "schedule",
  "isblocked",
  "abn_number",
  "seo_keywords",
  "seo_description",
  "isSponsor",
  "verified",
  "deletedAt",
] as const;

const LEGACY_SET = new Set<string>(LEGACY_BUSINESS_FIELDS);

// On a legacy account these are the person's own sign-in email and name; a
// business edit must never change them (the business's contact email is its
// own field on Business). The other direction, account to business, still
// copies them.
const ACCOUNT_OWNED = new Set<string>(["email", "name"]);

export const isObjectIdString = (v: unknown): v is string =>
  typeof v === "string" && /^[a-f0-9]{24}$/i.test(v) && mongoose.Types.ObjectId.isValid(v);

function pickLegacy(set: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(set)) if (LEGACY_SET.has(k)) out[k] = v;
  return out;
}

/** GeoJSON point from lat/lng, the same rule the User and Business save hooks use. */
function pointFrom(lat: unknown, lng: unknown) {
  return typeof lat === "number" && typeof lng === "number" && Number.isFinite(lat) && Number.isFinite(lng)
    ? { type: "Point", coordinates: [lng, lat] }
    : null;
}

const isDuplicateKey = (err: any) => err?.code === 11000;

// ---------------------------------------------------------------------------
// Legacy safety net
// ---------------------------------------------------------------------------

/**
 * Make sure a legacy business account has its Business record and owner
 * membership, creating them if missing (same rules as
 * scripts/migrate-businesses.js). Covers accounts created, or missed, after
 * the migration ran. Never changes an existing Business. Returns the business,
 * or null when the id is not a legacy business account.
 */
/**
 * Booking rules of a business carried over from a legacy account: what the
 * website always applied (no minimum notice, no limit ahead, 10-minute steps),
 * so its bookings work as before until the owner changes them in the app.
 * scripts/migrate-businesses.js writes the same values.
 */
export const LEGACY_BOOKING_RULES = {
  "booking_rules.min_notice_minutes": 0,
  "booking_rules.book_ahead_days": null,
  "booking_rules.slot_interval_minutes": 10,
};

export async function ensureLegacyBusiness(userId: string): Promise<any | null> {
  if (!isObjectIdString(userId)) return null;
  const u: any = await User.findById(userId).lean();
  if (!u || u.category !== "business" || !u.business_name) return null;

  const now = new Date();
  const fields = pickLegacy(u);
  delete fields.geo;
  const point = pointFrom(u.latitude, u.longitude);
  if (point) fields.geo = point;

  try {
    await Business.updateOne(
      { _id: u._id },
      {
        $setOnInsert: {
          ...fields,
          verified: !!u.verified,
          owner_id: u._id,
          category: "business",
          status: u.verified ? "live" : "in_review",
          went_live_at: u.verified ? u.createdAt || now : null,
          categories: u.business_category ? [u.business_category] : [],
          "verification.legacy": true,
          "verification.submitted_at": u.createdAt || now,
          ...LEGACY_BOOKING_RULES,
          // Keep the account's age, as the migration does (lists sort by it).
          createdAt: u.createdAt || now,
          updatedAt: u.updatedAt || u.createdAt || now,
        },
      },
      { upsert: true, timestamps: false },
    );
  } catch (err) {
    // A concurrent request created it first (fine), or another business already
    // has this name (cannot migrate automatically; leave it to the script's report).
    if (!isDuplicateKey(err)) throw err;
  }

  const business = await Business.findById(u._id).lean();
  if (!business) return null;

  try {
    await BusinessMember.updateOne(
      { business_id: u._id, user_id: u._id },
      { $setOnInsert: { role: "owner", status: "active", joined_at: u.createdAt || now } },
      { upsert: true },
    );
  } catch (err) {
    if (!isDuplicateKey(err)) throw err;
  }
  if (!u.active_business_id) {
    await User.updateOne({ _id: u._id, active_business_id: null }, { $set: { active_business_id: u._id } });
  }
  return business;
}

// ---------------------------------------------------------------------------
// Which business is a request acting for
// ---------------------------------------------------------------------------

export type PersonRef = {
  id: string;
  category?: string | null;
  active_business_id?: string | null;
};

export type ActingBusiness =
  | { ok: true; business: any; role: MemberRole }
  | { ok: false; code: "NOT_BUSINESS" | "NOT_MEMBER" };

/**
 * Resolve the business a person is acting for and their role in it.
 * `requestedId` is the business the client asked for (mobile: X-Business-Id;
 * web: the business of the session). Without one, the person's active
 * business is used, then, for a legacy business account, its own business.
 */
export async function resolveActingBusiness(
  person: PersonRef,
  requestedId?: string | null,
): Promise<ActingBusiness> {
  if (requestedId && !isObjectIdString(requestedId)) return { ok: false, code: "NOT_BUSINESS" };
  const legacyAccount = person.category === "business";
  const id = requestedId || person.active_business_id || (legacyAccount ? person.id : null);
  if (!id) return { ok: false, code: "NOT_BUSINESS" };

  const memberQuery = { business_id: id, user_id: person.id, status: "active" };
  let [business, member]: any[] = await Promise.all([
    Business.findById(id).lean(),
    BusinessMember.findOne(memberQuery).lean(),
  ]);
  if ((!business || !member) && legacyAccount && id === person.id) {
    business = await ensureLegacyBusiness(person.id);
    member = business ? await BusinessMember.findOne(memberQuery).lean() : null;
  }
  if (!business || business.status === "closed") return { ok: false, code: "NOT_BUSINESS" };
  if (!member) return { ok: false, code: "NOT_MEMBER" };
  return { ok: true, business, role: member.role };
}

/**
 * The business seen as the signed-in "user", in the shape business routes
 * have always used: `id` is the business id and the business fields come from
 * the business. For a legacy business this is exactly what the business
 * account itself used to give.
 */
export function toBusinessActingUser(person: AuthUser, business: any): AuthUser {
  return {
    ...person,
    id: String(business._id),
    category: "business",
    image: business.image,
    business_name: business.business_name,
    business_category: business.business_category,
    business_type: business.business_type ?? null,
    city_name: business.city_name,
    location: business.location,
    phone_number: business.phone_number,
    isblocked: !!(person.isblocked || business.isblocked),
    verified: !!business.verified,
  };
}

// ---------------------------------------------------------------------------
// Writes that keep a legacy account and its business in step
// ---------------------------------------------------------------------------

/**
 * Update a business (the source of truth) and mirror the legacy fields onto
 * its legacy account, if it has one. Returns the updated business, or null.
 */
export async function writeBusiness(
  businessId: string,
  set: Record<string, unknown>,
  unset: string[] = [],
): Promise<any | null> {
  const update: Record<string, unknown> = {};
  if (Object.keys(set).length) update.$set = set;
  if (unset.length) update.$unset = Object.fromEntries(unset.map((k) => [k, ""]));
  const updated = await Business.findByIdAndUpdate(businessId, update, {
    new: true,
    runValidators: true,
  }).lean();
  if (!updated) return null;

  const legacySet = pickLegacy(set);
  for (const k of ACCOUNT_OWNED) delete legacySet[k];
  const legacyUnset = unset.filter((k) => LEGACY_SET.has(k) && !ACCOUNT_OWNED.has(k));
  if (Object.keys(legacySet).length || legacyUnset.length) {
    const mirror: Record<string, unknown> = {};
    if (Object.keys(legacySet).length) mirror.$set = legacySet;
    if (legacyUnset.length) mirror.$unset = Object.fromEntries(legacyUnset.map((k) => [k, ""]));
    await User.updateOne({ _id: businessId, category: "business" }, mirror);
  }
  return updated;
}

/**
 * The other direction: a person-profile route changed fields on an account.
 * When that account is a legacy business, copy the overlapping fields to its
 * business. Does nothing for anyone else.
 */
export async function mirrorAccountToLegacyBusiness(
  userId: string,
  set: Record<string, unknown>,
  unset: string[] = [],
): Promise<void> {
  if (!isObjectIdString(userId)) return;
  const legacySet = pickLegacy(set);
  if ("latitude" in legacySet || "longitude" in legacySet) {
    const point = pointFrom(legacySet.latitude, legacySet.longitude);
    if (point) legacySet.geo = point;
  }
  const legacyUnset = unset.filter((k) => LEGACY_SET.has(k));
  if (!Object.keys(legacySet).length && !legacyUnset.length) return;
  const update: Record<string, unknown> = {};
  if (Object.keys(legacySet).length) update.$set = legacySet;
  if (legacyUnset.length) update.$unset = Object.fromEntries(legacyUnset.map((k) => [k, ""]));
  await Business.updateOne({ _id: userId, owner_id: userId }, update);
}

/** Remove a legacy business and every membership of its account (account deleted). */
export async function deleteLegacyBusinessOf(userId: string): Promise<void> {
  if (!isObjectIdString(userId)) return;
  await Promise.all([
    Business.deleteOne({ _id: userId, owner_id: userId }),
    BusinessMember.deleteMany({ $or: [{ business_id: userId }, { user_id: userId }] }),
  ]);
}

/** A business by id for super-admin tools (creating it for a not-yet-migrated legacy account). */
export async function findBusinessForAdmin(id: string): Promise<any | null> {
  if (!isObjectIdString(id)) return null;
  return (await Business.findById(id).lean()) ?? (await ensureLegacyBusiness(id));
}

/** Super-admin verification decision. Keeps `verified` equal to (status === "live"). */
export async function setBusinessVerified(
  id: string,
  verified: boolean,
  reviewerId?: string | null,
): Promise<any | null> {
  const current: any = await Business.findById(id).select("went_live_at").lean();
  if (!current) return null;
  const now = new Date();
  return writeBusiness(id, {
    verified,
    status: verified ? "live" : "in_review",
    ...(verified && !current.went_live_at ? { went_live_at: now } : {}),
    "verification.reviewed_at": now,
    "verification.reviewed_by": reviewerId && isObjectIdString(reviewerId) ? reviewerId : null,
  });
}

/** Super-admin rejects a business's verification, with a reason the owner sees. */
export async function rejectBusiness(
  id: string,
  reason: string,
  reviewerId?: string | null,
): Promise<any | null> {
  return writeBusiness(id, {
    verified: false,
    status: "rejected",
    "verification.rejection_reason": reason,
    "verification.reviewed_at": new Date(),
    "verification.reviewed_by": reviewerId && isObjectIdString(reviewerId) ? reviewerId : null,
  });
}
