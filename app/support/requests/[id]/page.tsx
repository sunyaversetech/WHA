import TicketView from "@/components/Support/TicketView";
import { buildMetadata, SITE_NAME } from "@/lib/seo";

// A person's own support request. Private, so search engines are told not to list it.
export const metadata = buildMetadata({
  title: `Your support request | ${SITE_NAME}`,
  description: "Read the conversation on your WHA support request and reply.",
  path: "/support",
  noindex: true,
});

export default async function SupportRequestPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <main className="min-h-screen bg-white">
      <div className="mx-auto max-w-3xl px-6 py-12 md:py-16">
        <TicketView id={id} />
      </div>
    </main>
  );
}
