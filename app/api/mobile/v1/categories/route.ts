import { mobileOk } from "@/server/lib/mobileResponse";
import { FEED_CATEGORIES } from "@/server/lib/feedCategories";

// GET /api/mobile/v1/categories — the category list shared by events and
// businesses (What's On filters, collections and card icons). Public.
export async function GET() {
  return mobileOk({ categories: FEED_CATEGORIES });
}
