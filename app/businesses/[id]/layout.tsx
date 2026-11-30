import { notFound, permanentRedirect } from "next/navigation";
import { getBusiness } from "./get-business";

// loading.tsx (this same segment) wraps page.tsx in a Suspense boundary —
// once that boundary starts streaming its fallback, the response has
// already committed to a 200 status, and nothing page.tsx does later
// (notFound()/redirect()) can change that anymore. A layout.tsx at the
// same segment renders OUTSIDE that Suspense boundary, so the not-found
// and canonicalization decisions both need to live here instead of in
// page.tsx, where they'd silently always report 200 (see
// app/events/[id]/layout.tsx for the same pattern + more detail).
export default async function BusinessIdLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const business = await getBusiness(id);

  if (business === null) {
    notFound();
  }

  // business.slug is the one true canonical URL — redirect away from any
  // other form that also resolves to it (a legacy ObjectId link, wrong
  // case, etc). A business somehow still missing a slug (the pre-backfill
  // fallback path in resolve-business.ts) has nothing to redirect to, so
  // business.slug being falsy correctly skips this rather than redirecting
  // to "undefined".
  if (business?.slug && business.slug !== id) {
    permanentRedirect(`/businesses/${business.slug}`);
  }

  return children;
}
