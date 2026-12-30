import { SITE_URL } from "@/lib/seo";
import { loadEmbedData } from "@/server/lib/embedData";
import EmbedBooking from "@/components/Embed/EmbedBooking";
import EmbedShell from "@/components/Embed/EmbedShell";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ businessSlug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** "000000" or "#1A2b3c" to "#1a2b3c"; anything else is ignored. */
function hexColor(raw: string | undefined): string | null {
  const m = raw?.trim().match(/^#?([0-9a-fA-F]{6}|[0-9a-fA-F]{3})$/);
  if (!m) return null;
  const h = m[1].length === 3 ? m[1].split("").map((c) => c + c).join("") : m[1];
  return `#${h.toLowerCase()}`;
}

export default async function EmbedPage({ params, searchParams }: Props) {
  const { businessSlug } = await params;
  const q = await searchParams;
  const theme = one(q.theme) === "dark" ? "dark" : "light";
  const primary = hexColor(one(q.primaryColor));
  const popup = one(q.mode) === "popup";
  const data = await loadEmbedData(businessSlug);

  return (
    <EmbedShell
      slug={"unavailable" in data ? businessSlug : data.slug}
      theme={theme}
      primary={primary}
      popup={popup}
      allowedDomains={"unavailable" in data ? [] : data.allowed_domains}
      siteUrl={SITE_URL}>
      {"unavailable" in data ? (
        <p className="m-0 py-10 text-center text-sm" style={{ color: "var(--e-muted)" }}>
          {data.unavailable}
        </p>
      ) : (
        <EmbedBooking data={data} serviceId={one(q.serviceId) ?? null} />
      )}
    </EmbedShell>
  );
}
