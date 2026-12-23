import { NextRequest } from "next/server";
import { mobileError, mobileOk } from "@/server/lib/mobileResponse";
import { parseFeedQuery } from "@/server/lib/whatsOnQuery";
import { buildWhatsOn } from "@/server/lib/whatsOn";
import { cachedFeed, feedCacheKey, FEED_CACHE_SECONDS } from "@/server/lib/feedCache";
import { markFeed, viewerSaved } from "@/server/lib/feedSaved";

export const dynamic = "force-dynamic";

// GET /api/mobile/v1/whats-on — the Explore feed. Public: no sign-in needed.
// See docs/mobile/04-api-reference.md ("What's On") for parameters and blocks.
export async function GET(req: NextRequest) {
  const parsed = parseFeedQuery(req.nextUrl.searchParams);
  if ("error" in parsed) {
    const { message, field, code, meta } = parsed.error;
    return mobileError(message, 400, { field, ...meta }, code);
  }
  const q = parsed.query;
  try {
    const { value, hit } = await cachedFeed(feedCacheKey("feed", q), async () => ({
      ...(await buildWhatsOn(q)),
      generated_at: new Date().toISOString(),
    }));
    const { generated_at, ...data } = value;
    // Each card says whether the signed-in viewer saved it.
    return mobileOk(markFeed(data, await viewerSaved(req)), {
      location: { city: q.city, lat: q.lat, lng: q.lng },
      timezone: q.tz,
      radius_km: q.radius_km,
      generated_at,
      cached: hit,
      max_age_seconds: FEED_CACHE_SECONDS,
    });
  } catch (err) {
    console.error("What's On failed", err);
    return mobileError("Could not load What's On", 500, null, "SERVER_ERROR");
  }
}
