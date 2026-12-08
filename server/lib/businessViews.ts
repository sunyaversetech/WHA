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
