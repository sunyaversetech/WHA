import Business from "@/server/models/Business.model";
import BusinessMember from "@/server/models/BusinessMember.model";
import { ensureLegacyBusiness } from "./businessAccess";
import { FREE_BUSINESS_LIMIT } from "@/lib/business-plan";

// How many businesses one person may own. Everyone is on the free plan for
// now; paid plans (more businesses) come later, and this is the one place
// that will read a person's plan when they do.

// The number itself lives in lib/business-plan.ts, which the website's pages
// also read. Only open businesses count; closed ones don't.
export { FREE_BUSINESS_LIMIT };

export type BusinessAllowance = {
  plan: "free";
  limit: number;
  /** Open businesses this person owns now. */
  used: number;
  can_add: boolean;
};

export const businessLimitMessage = (limit: number) =>
  `The free plan includes up to ${limit} businesses. Paid plans for more businesses are coming soon.`;

/** How many businesses this person owns and whether they may add another. */
export async function businessAllowance(person: { id: string; category?: string | null }): Promise<BusinessAllowance> {
  // A legacy business account owns its own business; make sure that is on record.
  if (person.category === "business") await ensureLegacyBusiness(person.id);
  const owned = await BusinessMember.find({ user_id: person.id, role: "owner", status: "active" })
    .select("business_id")
    .lean();
  const used = owned.length
    ? await Business.countDocuments({ _id: { $in: owned.map((m: any) => m.business_id) }, status: { $ne: "closed" } })
    : 0;
  const limit = FREE_BUSINESS_LIMIT;
  return { plan: "free", limit, used, can_add: used < limit };
}
