import { NextRequest } from "next/server";
import { mobileError, mobileOk } from "@/server/lib/mobileResponse";
import { parseFeedQuery } from "@/server/lib/whatsOnQuery";
import { buildCollection } from "@/server/lib/whatsOn";
import { cachedFeed, feedCacheKey, FEED_CACHE_SECONDS } from "@/server/lib/feedCache";
import { markCards, viewerSaved } from "@/server/lib/feedSaved";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ key: string }> };

// GET /api/mobile/v1/whats-on/collections/:key — every item of one collection
// near the viewer. Same location parameters as the feed (lat & lng or city, tz,
// radius_km); filter parameters are ignored. Public.
export async function GET(req: NextRequest, { params }: Ctx) {
  const { key: rawKey } = await params;
  const key = rawKey.toLowerCase();
  if (!/^[a-z0-9-]{2,40}$/.test(key)) return mobileError("Collection not found", 404, null, "COLLECTION_NOT_FOUND");
  const parsed = parseFeedQuery(req.nextUrl.searchParams);
  if ("error" in parsed) {
    const { message, field, code, meta } = parsed.error;
    return mobileError(message, 400, { field, ...meta }, code);
  }
  const q = parsed.query;
  try {
    const { value, hit } = await cachedFeed(feedCacheKey(`collection:${key}`, { lat: q.lat, lng: q.lng, city: q.city, tz: q.tz, radius_km: q.radius_km }), async () => ({
      result: await buildCollection(key, q),
      generated_at: new Date().toISOString(),
    }));
    if (!value.result) return mobileError("Collection not found", 404, null, "COLLECTION_NOT_FOUND");
    // Each card says whether the signed-in viewer saved it.
    const saved = await viewerSaved(req);
    return mobileOk({ ...value.result, items: markCards(value.result.items, saved) }, {
      location: { city: q.city, lat: q.lat, lng: q.lng },
      timezone: q.tz,
      radius_km: q.radius_km,
      generated_at: value.generated_at,
      cached: hit,
      max_age_seconds: FEED_CACHE_SECONDS,
    });
  } catch (err) {
    console.error("What's On collection failed", err);
    return mobileError("Could not load this collection", 500, null, "SERVER_ERROR");
  }
}
