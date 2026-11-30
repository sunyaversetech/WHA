import { cache } from "react";
import { connectToDb } from "@/lib/db";
import { resolveBusinessBySlugOrId } from "@/lib/resolve-business";

// cache() dedupes this within a single request — layout.tsx (which decides
// notFound() before loading.tsx's Suspense boundary can commit the
// response to a 200, see that file) and page.tsx/generateMetadata all
// share one call.
//
// connectToDb() swallows its own connection errors instead of throwing
// (lib/db.ts) — a transient DB hiccup otherwise surfaces as an uncaught
// Mongoose buffering-timeout error here and takes down the whole page with
// a 500, even though this is an SEO/metadata enhancement layered on top of
// a page whose real content comes from the client component's own fetch.
export const getBusiness = cache(async (id: string) => {
  try {
    await connectToDb();
    return await resolveBusinessBySlugOrId(id);
  } catch (err) {
    console.error(
      `getBusiness(${id}): DB fetch failed, degrading gracefully`,
      err,
    );
    // undefined (DB error) vs null (query ran, no such business) —
    // layout.tsx/generateMetadata only notFound/noindex the genuine case,
    // not a transient hiccup.
    return undefined;
  }
});
