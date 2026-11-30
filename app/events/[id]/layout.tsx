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

  const lowerId = id.toLowerCase();
  if (id !== lowerId) {
    permanentRedirect(`/events/${lowerId}`);
  }

  const event = await getEvent(id);
  if (event === null) {
    notFound();
  }

  return children;
}
