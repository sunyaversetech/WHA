import { cache } from "react";
import { connectToDb } from "@/lib/db";
import { getCachedSingleEventData } from "@/server/lib/getSingleEventData";

// Matches the client page's own slug normalization (SingleEventPage.tsx) so
// the server-fetched data lands under the same React Query key the client
// hook (useGetSingleEvent) looks for — in practice a no-op, since real
// slugs are already lowercase/alphanumeric, but keeps them guaranteed
// identical rather than assumed identical.
export function normalizeSlug(id: string) {
  return id.toLowerCase().replace(/[^a-z0-9]/g, "");
}

// cache() dedupes this within a single request — layout.tsx (which decides
// notFound()/redirect() before loading.tsx's Suspense boundary can commit
// the response to a 200, see that file) and page.tsx/generateMetadata all
// share one call, which itself hits getCachedSingleEventData, a
// 60s-revalidated cache shared across requests/users (see
// server/lib/getSingleEventData.ts for why and its staleness tradeoffs).
//
// connectToDb() swallows its own connection errors instead of throwing
// (lib/db.ts), so a transient DB hiccup leaves the connection not actually
// ready and the query below fails on its own (Mongoose's buffering-timeout
// error) — uncaught, that was taking down the whole page with a 500 even
// though this is purely an SEO/metadata enhancement layered on top of a
// page whose real content comes from the client component's own fetch. A
// failure here should degrade to "render without the enhancement", never
// crash the page.
export const getEvent = cache(async (slug: string) => {
  try {
    await connectToDb();
    return await getCachedSingleEventData(normalizeSlug(slug));
  } catch (err) {
    console.error(`getEvent(${slug}): DB fetch failed, degrading gracefully`, err);
    // undefined (DB error) vs null (query ran, no such event) — layout.tsx
    // and generateMetadata only noindex/notFound the genuine case, not a
    // transient hiccup.
    return undefined;
  }
});
