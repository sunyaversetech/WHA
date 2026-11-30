import { notFound } from "next/navigation";
import { getBusiness } from "./get-business";

// loading.tsx (this same segment) wraps page.tsx in a Suspense boundary —
// once that boundary starts streaming its fallback, the response has
// already committed to a 200 status, and nothing page.tsx does later
// (notFound()) can change that anymore. A layout.tsx at the same segment
// renders OUTSIDE that Suspense boundary, so the not-found decision needs
// to live here instead of in page.tsx, where it'd silently always report
// 200 (see app/events/[id]/layout.tsx for the same pattern + more detail).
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

  return children;
}
