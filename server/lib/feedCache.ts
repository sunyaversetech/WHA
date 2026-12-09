import { createHash } from "crypto";
import { Redis } from "@upstash/redis";

// Short-lived cache for What's On responses in the existing Upstash Redis.
// Everything here fails open: without Redis settings, or when Redis errors,
// the feed is simply built fresh.

export const FEED_CACHE_SECONDS = 60;
const PREFIX = "wha:feed:v1:";

let client: Redis | null | undefined;
function redis(): Redis | null {
  if (client !== undefined) return client;
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  // no-store: Next's fetch caching must not sit under the Upstash REST calls.
  client = url && token ? new Redis({ url, token, cache: "no-store" }) : null;
  return client;
}

// Upstash errors quote the whole command, which here includes the page.
const brief = (err: unknown) => String((err as Error)?.message ?? err).slice(0, 200);

export function feedCacheKey(scope: string, params: unknown): string {
  return PREFIX + scope + ":" + createHash("sha1").update(JSON.stringify(params)).digest("hex");
}

/** Cached value, or the result of `build` (then cached). Says which it was. */
export async function cachedFeed<T>(key: string, build: () => Promise<T>): Promise<{ value: T; hit: boolean }> {
  const r = redis();
  if (r) {
    try {
      const hit = await r.get<T>(key);
      if (hit != null) return { value: hit, hit: true };
    } catch (err) {
      console.error("What's On cache read failed:", brief(err));
    }
  }
  const value = await build();
  if (r) {
    try {
      await r.set(key, value, { ex: FEED_CACHE_SECONDS });
    } catch (err) {
      console.error("What's On cache write failed:", brief(err));
    }
  }
  return { value, hit: false };
}
