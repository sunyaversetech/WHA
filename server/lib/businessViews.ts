import Business from "@/server/models/Business.model";
import BusinessMember, { type MemberRole } from "@/server/models/BusinessMember.model";
import { ensureLegacyBusiness } from "./businessAccess";

// What the mobile app is sent about businesses. Field names here are the API's
// own (camel-free, matching the rest of /api/mobile/v1): `name` is the
// business's name, not the account holder's.

export type BusinessSummary = {
  id: string;
  name: string;
  slug: string | null;
  image: string | null;
  role: MemberRole;
  status: string;
  mode: string;
  booking_model: string;
  city: string | null;
  categories: string[];
  /** Carried over from a legacy business account (no setup checklist). */
  legacy: boolean;
  /** Blocked by WHA: visible to members, but no changes allowed. */
  blocked: boolean;
};

export function toBusinessSummary(b: any, role: MemberRole): BusinessSummary {
  return {
    id: String(b._id),
    name: b.business_name,
    slug: b.slug ?? null,
    image: b.image || null,
    role,
    status: b.status,
    mode: b.mode ?? "venue",
    booking_model: b.booking_model ?? "book",
    city: b.city_name || b.city || b.service_area?.base_city || null,
    categories: b.categories?.length ? b.categories : b.business_category ? [b.business_category] : [],
    legacy: !!b.verification?.legacy,
    blocked: !!b.isblocked,
  };
}

/**
 * Businesses a person is an active member of (closed ones left out), owners'
 * first, then by name. A legacy business account gets its business created
 * first if the migration has not reached it.
 */
export async function listPersonBusinesses(person: { id: string; category?: string | null }): Promise<BusinessSummary[]> {
  if (person.category === "business") await ensureLegacyBusiness(person.id);
  const memberships = await BusinessMember.find({ user_id: person.id, status: "active" })
    .select("business_id role")
    .lean<{ business_id: any; role: MemberRole }[]>();
  if (!memberships.length) return [];
  const roleOf = new Map(memberships.map((m) => [String(m.business_id), m.role]));
  const businesses = await Business.find({
    _id: { $in: memberships.map((m) => m.business_id) },
    status: { $ne: "closed" },
  }).lean<any[]>();
  const rank = (r: MemberRole) => (r === "owner" ? 0 : r === "admin" ? 1 : 2);
  return businesses
    .map((b) => toBusinessSummary(b, roleOf.get(String(b._id))!))
    .sort((a, b) => rank(a.role) - rank(b.role) || a.name.localeCompare(b.name));
}

/** One business in full, for its members. Staff do not see the ABN or payouts. */
export function toBusinessDetail(b: any, role: MemberRole) {
  const privileged = role === "owner" || role === "admin";
  return {
    ...toBusinessSummary(b, role),
    about: b.about ?? "",
    phone: b.phone_number ?? null,
    email: b.email ?? null,
    website: b.website ?? null,
    instagram: b.instagram ?? null,
    abn: privileged ? b.abn_number ?? null : undefined,
    address: b.location ?? null,
    parking_note: b.parking_note ?? null,
    base_city: b.service_area?.base_city ?? null,
    latitude: b.latitude ?? null,
    longitude: b.longitude ?? null,
    photos: b.venue_images ?? [],
    portfolio: b.portfolio_images ?? [],
    booking_link: b.booking_link ?? null,
    booking_rules: b.booking_rules ?? null,
    cancellation_policy: b.cancellation_policy ?? null,
    pause: b.pause?.kind ? b.pause : null,
    service_area: b.service_area ?? null,
    gst_registered: !!b.gst_registered,
    payouts: privileged
      ? {
          connected: !!b.payouts?.stripe_account_id,
          charges_enabled: !!b.payouts?.charges_enabled,
          payouts_enabled: !!b.payouts?.payouts_enabled,
          details_submitted: !!b.payouts?.details_submitted,
          schedule: b.payouts?.schedule ?? "weekly",
        }
      : undefined,
    verification: {
      submitted_at: b.verification?.submitted_at ?? null,
      reviewed_at: b.verification?.reviewed_at ?? null,
      rejection_reason: b.verification?.rejection_reason ?? null,
    },
    went_live_at: b.went_live_at ?? null,
    rating_avg: b.rating_avg ?? null,
    review_count: b.review_count ?? 0,
    created_at: b.createdAt ?? null,
  };
}
