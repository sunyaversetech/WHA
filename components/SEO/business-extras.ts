import { cache } from "react";
import { connectToDb } from "@/lib/db";
import Business from "@/server/models/Business.model";

export type BusinessSeoExtras = {
  rating_avg?: number | null;
  review_count?: number;
  mode?: string;
  website?: string;
  instagram?: string;
  about?: string;
};

// Fields the business page's structured data and description use that the
// shared resolver (lib/resolve-business.ts) doesn't select. One small
// by-_id lookup, deduped per request; on any error the page just emits
// less structured data rather than failing.
export const getBusinessSeoExtras = cache(async (businessId: unknown): Promise<BusinessSeoExtras> => {
  if (!businessId) return {};
  try {
    await connectToDb();
    const doc = await Business.findById(businessId, "rating_avg review_count mode website instagram about").lean<BusinessSeoExtras>();
    return doc ?? {};
  } catch (err) {
    console.error("getBusinessSeoExtras: failed, omitting extras", err);
    return {};
  }
});
