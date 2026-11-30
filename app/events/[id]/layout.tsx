import { notFound, permanentRedirect } from "next/navigation";
import { getEvent } from "./get-event";

// loading.tsx (this same segment) wraps page.tsx in a Suspense boundary —
// once that boundary starts streaming its fallback, the response has
// already committed to a 200 status, and nothing page.tsx does later
// (notFound()/redirect()) can change that anymore. A layout.tsx at the
// same segment renders OUTSIDE that Suspense boundary, so the
// canonicalization redirect and not-found decision both need to live here
// instead of in page.tsx, where they'd silently always report 200.
export default async function EventIdLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const event = await getEvent(id);

  if (event === null) {
    notFound();
  }

  // event.slug is the one true canonical URL for this event — redirect
  // away from ANY other form that also resolves to it via get-event.ts's
  // normalizeSlug() (wrong case, hyphens, a legacy ObjectId, etc.), not
  // just a case mismatch. normalizeSlug() strips more than casing, so a
  // case-only check previously let non-canonical-but-matching requests
  // (e.g. a hyphenated slug) through with a 200 instead of redirecting.
  if (event?.slug && event.slug !== id) {
    permanentRedirect(`/events/${event.slug}`);
  }

  return children;
}
