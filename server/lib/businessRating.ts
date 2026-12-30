import Business from "@/server/models/Business.model";
import { Review } from "@/server/models/Review.model";
import { resolveBusinessBySlugOrId } from "@/lib/resolve-business";
import logger from "@/lib/logger";

// Business.rating_avg / review_count, kept in step with reviews. Reviews name
// their business by id, slug or a slug of its name (older ones), so all three
// count. Refreshed whenever a review is written, edited or deleted.

const nameSlug = (name: unknown) => String(name ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");

export function reviewKeys(b: { _id: unknown; slug?: string | null; business_name?: string | null }): string[] {
  return [...new Set([String(b._id), b.slug, nameSlug(b.business_name)].filter((k): k is string => !!k))];
}

/** Recount one business's rating. `key` is a review's business_id (or the business id). Never throws. */
export async function refreshBusinessRating(key: unknown): Promise<void> {
  try {
    if (!key) return;
    const b: any = await resolveBusinessBySlugOrId(String(key));
    if (!b?._id) return;
    const doc: any = await Business.findById(b._id).select("slug business_name").lean();
    if (!doc) return;
    const [row] = await Review.aggregate([
      { $match: { business_id: { $in: reviewKeys(doc) }, hidden: { $ne: true } } },
      { $group: { _id: null, sum: { $sum: "$rating" }, n: { $sum: 1 } } },
    ]);
    const n = row?.n ?? 0;
    await Business.updateOne(
      { _id: doc._id },
      { $set: { rating_avg: n ? Math.round((row.sum / n) * 10) / 10 : null, review_count: n } },
    );
  } catch (err) {
    logger.error({ err, key: String(key) }, "Failed to refresh a business rating");
  }
}
