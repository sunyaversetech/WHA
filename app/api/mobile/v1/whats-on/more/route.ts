import { NextRequest } from "next/server";
import { mobileError, mobileOk } from "@/server/lib/mobileResponse";
import { isCurated, parseFeedQuery } from "@/server/lib/whatsOnQuery";
import { buildFeedList, type FeedListName } from "@/server/lib/whatsOn";
import { cachedFeed, feedCacheKey, FEED_CACHE_SECONDS } from "@/server/lib/feedCache";
import { markCards, viewerSaved } from "@/server/lib/feedSaved";

export const dynamic = "force-dynamic";

const LISTS: FeedListName[] = ["events", "services", "sorted"];
const MAX_LIMIT = 50;

/**
 * GET /api/mobile/v1/whats-on/more — page past a filtered feed's caps. Same
 * parameters as /whats-on, plus list=events|services|sorted, offset, limit
 * (1–50, default 20). The curated page (no filters) has no lists to page.
 */
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const parsed = parseFeedQuery(sp);
  if ("error" in parsed) {
    const { message, field, code, meta } = parsed.error;
    return mobileError(message, 400, { field, ...meta }, code);
  }
  const q = parsed.query;
  if (isCurated(q)) return mobileError("Add a filter, a day or a sort to page through results", 400, { field: "tab" }, "INVALID_PARAM");
  const list = (sp.get("list") ?? (q.sort === "rec" ? "events" : "sorted")) as FeedListName;
  if (!LISTS.includes(list) || (list === "sorted") !== (q.sort !== "rec")) {
    return mobileError(q.sort === "rec" ? 'list must be "events" or "services"' : 'list must be "sorted" when sort is set', 400, { field: "list" }, "INVALID_PARAM");
  }
  const offset = Number(sp.get("offset") ?? 0);
  const limit = Number(sp.get("limit") ?? 20);
  if (!Number.isInteger(offset) || offset < 0 || offset > 5000) return mobileError("offset must be 0 or more", 400, { field: "offset" }, "INVALID_PARAM");
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT) return mobileError(`limit must be 1 to ${MAX_LIMIT}`, 400, { field: "limit" }, "INVALID_PARAM");
  try {
    const { value, hit } = await cachedFeed(feedCacheKey("more", { q, list, offset, limit }), () => buildFeedList(q, list, offset, limit));
    return mobileOk({ ...value, items: markCards(value.items, await viewerSaved(req)) }, {
      list,
      offset,
      cached: hit,
      max_age_seconds: FEED_CACHE_SECONDS,
    });
  } catch (err) {
    console.error("What's On paging failed", err);
    return mobileError("Could not load more", 500, null, "SERVER_ERROR");
  }
}
