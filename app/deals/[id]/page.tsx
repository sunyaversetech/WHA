import type { Metadata } from "next";
import { cache } from "react";
import { notFound, permanentRedirect } from "next/navigation";
import { connectToDb } from "@/lib/db";
import { Deal } from "@/server/models/DealSchema.model";
import { absoluteUrl, breadcrumbJsonLd, businessEntityId, DEFAULT_OG_IMAGE, SITE_NAME } from "@/lib/seo";
import { slugOrIdFilter } from "@/server/lib/slug";
import JsonLd from "@/components/SEO/JsonLd";
import DealDetailPage from "@/components/Deal/SingleDealPage";

type Props = { params: Promise<{ id: string }> };

function truncate(text: string, max: number) {
  if (!text) return text;
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

// cache() dedupes this within a single request, so generateMetadata and the
// page body both calling it only hits the DB once. Accepts either the new
// slug or a legacy raw id (see slugOrIdFilter).
//
// connectToDb() swallows its own connection errors instead of throwing
// (lib/db.ts) — a transient DB hiccup otherwise surfaces as an uncaught
// Mongoose buffering-timeout error here and takes down the whole page with
// a 500, even though this is an SEO/metadata enhancement layered on top of
// a page whose real content comes from the client component's own fetch.
const getDeal = cache(async (id: string) => {
  try {
    await connectToDb();
    return await Deal.findOne(slugOrIdFilter(id))
      .select("slug title description city discount_percentage price image valid_till")
      .populate("user", "business_name slug")
      .lean<any>();
  } catch (err) {
    console.error(`getDeal(${id}): DB fetch failed, degrading gracefully`, err);
    // undefined (DB error) vs null (query ran, no such deal) — generateMetadata
    // only noindexes the genuine case, not a transient hiccup.
    return undefined;
  }
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const deal = await getDeal(id);

  if (deal === null) {
    return { title: "Deal not found", robots: { index: false, follow: false } };
  }
  if (!deal) {
    return {};
  }

  const discount = deal.discount_percentage
    ? `${deal.discount_percentage}% off — `
    : "";
  const business = deal.user?.business_name ? ` at ${deal.user.business_name}` : "";
  const title = `${discount}${deal.title}${business}${deal.city ? `, ${deal.city}` : ""}`;
  const description = truncate(
    deal.description?.replace(/\s+/g, " ").trim() ||
      `${deal.title}${deal.city ? ` in ${deal.city}` : ""}. Redeem this deal on What's Happening Australia.`,
    160,
  );
  const url = absoluteUrl(`/deals/${deal.slug || id}`);
  const image = deal.image ? { url: deal.image, alt: deal.title } : DEFAULT_OG_IMAGE;
  const expired = deal.valid_till && new Date(deal.valid_till) < new Date();

  return {
    title,
    description,
    alternates: { canonical: url },
    robots: expired ? { index: false, follow: false } : undefined,
    openGraph: {
      type: "website",
      siteName: SITE_NAME,
      locale: "en_AU",
      title,
      description,
      url,
      images: [image],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [image.url],
    },
  };
}

export default async function Page({ params }: Props) {
  const { id } = await params;
  const deal = await getDeal(id);

  if (deal === null) {
    notFound();
  }

  // deal.slug is the one true canonical URL — redirect away from any
  // other form that also resolves to it (a legacy ObjectId link, etc).
  // /deals/[id] has no loading.tsx in its ancestry (its list page's own
  // loading.tsx lives in a (list) route group precisely so it doesn't wrap
  // this segment), so this can safely call permanentRedirect() directly
  // here rather than needing a layout.tsx (compare app/events/[id] and
  // app/businesses/[id], which do).
  if (deal?.slug && deal.slug !== id) {
    permanentRedirect(`/deals/${deal.slug}`);
  }

  const url = deal ? absoluteUrl(`/deals/${deal.slug || id}`) : absoluteUrl(`/deals/${id}`);

  if (!deal) {
    return <DealDetailPage params={{ id }} />;
  }

  const offerJsonLd = {
    "@context": "https://schema.org",
    "@type": "Offer",
    "@id": `${url}#offer`,
    name: deal.title,
    description: deal.description?.replace(/\s+/g, " ").trim(),
    url,
    image: deal.image || DEFAULT_OG_IMAGE.url,
    ...(deal.price != null && { price: deal.price, priceCurrency: "AUD" }),
    ...(deal.valid_till && {
      validThrough: new Date(deal.valid_till).toISOString(),
    }),
    availability: "https://schema.org/InStock",
    ...(deal.discount_percentage && {
      // Free text is the only honest way to express "N% off" without a
      // known original price.
      disambiguatingDescription: `${deal.discount_percentage}% off`,
    }),
    ...(deal.user?.business_name && {
      seller: {
        "@type": "Organization",
        // Same @id as the LocalBusiness node on the business's own page.
        ...(deal.user.slug && { "@id": businessEntityId(deal.user.slug) }),
        name: deal.user.business_name,
        ...(deal.user.slug && { url: absoluteUrl(`/businesses/${deal.user.slug}`) }),
      },
    }),
  };

  const breadcrumbs = breadcrumbJsonLd([
    { name: "Deals", path: "/deals" },
    { name: deal.title, path: `/deals/${deal.slug || id}` },
  ]);

  return (
    <>
      <JsonLd data={offerJsonLd} />
      <JsonLd data={breadcrumbs} />
      <DealDetailPage params={{ id }} />
    </>
  );
}
