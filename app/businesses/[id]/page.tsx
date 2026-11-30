import type { Metadata } from "next";
import { absoluteUrl, SITE_URL, DEFAULT_OG_IMAGE } from "@/lib/seo";
import { deriveAddressRegion, extractAuStateFromCity } from "@/lib/au-address";
import JsonLd from "@/components/SEO/JsonLd";
import BusinessPage from "@/components/Business/SingleBusinessPage/SingleBusinessPage";
import { getBusiness } from "./get-business";

// Schema.org subtype by business_category, falling back to generic
// LocalBusiness — matches the category vocabulary in
// server/lib/getBusinessListData.ts's CATEGORY_MAP.
const CATEGORY_SCHEMA_TYPE: Record<string, string> = {
  automotive: "AutoRepair",
  electrician: "Electrician",
  restaurant: "Restaurant",
  painter: "HousePainter",
  removalists: "MovingCompany",
  barber: "HairSalon",
  plumber: "Plumber",
  "food truck": "FoodEstablishment",
  catering: "FoodEstablishment",
  health: "MedicalBusiness",
  retails: "Store",
};

const WEEKDAY_ORDER = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];

type Props = { params: Promise<{ id: string }> };

function truncate(text: string, max: number) {
  if (!text) return text;
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const business = await getBusiness(id);

  if (business === null || business?.isblocked || business?.deletedAt) {
    return {
      title: "Business not found",
      robots: { index: false, follow: false },
    };
  }
  if (!business) {
    return {};
  }

  const place = business.city_name || business.location || business.city;
  const title = place
    ? `${business.business_name} — ${place}`
    : business.business_name;
  const description = truncate(
    business.seo_description?.trim() ||
      `${business.business_name}${place ? ` in ${place}` : ""}${
        business.business_category ? ` — ${business.business_category}` : ""
      }. Find details, deals and events on What's Happening Australia.`,
    160,
  );
  const url = absoluteUrl(`/businesses/${business.slug || id}`);
  const image = business.image
    ? { url: business.image, alt: business.business_name }
    : DEFAULT_OG_IMAGE;
  const keywords: string[] | undefined =
    business.seo_keywords?.length > 0 ? business.seo_keywords : undefined;

  return {
    title,
    description,
    keywords,
    alternates: { canonical: url },
    openGraph: {
      type: "website",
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
  // Not-found decision already happened in layout.tsx (must run there,
  // outside loading.tsx's Suspense boundary) — this is the same
  // cache()-deduped call, so it doesn't re-query.
  const business = await getBusiness(id);

  if (!business || business.isblocked || business.deletedAt) {
    return <BusinessPage />;
  }

  const url = absoluteUrl(`/businesses/${business.slug || id}`);

  const place = business.city_name || business.location || business.city;
  const breadcrumbJsonLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: SITE_URL },
      {
        // No standalone "/businesses" hub page exists yet — the home page
        // is the real, canonical business-discovery surface today ("/search"
        // itself just canonicalises back to "/").
        "@type": "ListItem",
        position: 2,
        name: "Local Businesses",
        item: SITE_URL,
      },
      {
        "@type": "ListItem",
        position: 3,
        name: business.business_name,
        item: url,
      },
    ],
  };

  const region =
    deriveAddressRegion({
      addressText: business.location,
      lat: business.latitude,
      lng: business.longitude,
    }) ?? extractAuStateFromCity(business.city_name || business.city);

  const openingHoursSpecification = business.is24_7
    ? WEEKDAY_ORDER.map((day) => ({
        "@type": "OpeningHoursSpecification",
        dayOfWeek: `https://schema.org/${day}`,
        opens: "00:00",
        closes: "23:59",
      }))
    : Array.isArray(business.schedule)
      ? business.schedule
          .filter((entry: any) => entry?.isOpen && entry.openTime && entry.closeTime)
          .map((entry: any) => ({
            "@type": "OpeningHoursSpecification",
            dayOfWeek: `https://schema.org/${entry.day}`,
            opens: entry.openTime,
            closes: entry.closeTime,
          }))
      : undefined;

  const localBusinessJsonLd = {
    "@context": "https://schema.org",
    "@type": CATEGORY_SCHEMA_TYPE[business.business_category?.toLowerCase()] || "LocalBusiness",
    name: business.business_name,
    description:
      business.seo_description?.trim() ||
      `${business.business_name}${place ? ` in ${place}` : ""}${
        business.business_category ? ` — ${business.business_category}` : ""
      }.`,
    image: business.image || DEFAULT_OG_IMAGE.url,
    url,
    ...(business.phone_number && { telephone: business.phone_number }),
    ...(place && {
      address: {
        "@type": "PostalAddress",
        addressLocality: place,
        ...(region && { addressRegion: region }),
        addressCountry: "AU",
      },
    }),
    ...(business.latitude != null &&
      business.longitude != null && {
        geo: {
          "@type": "GeoCoordinates",
          latitude: business.latitude,
          longitude: business.longitude,
        },
      }),
    ...(openingHoursSpecification?.length && { openingHoursSpecification }),
  };

  return (
    <>
      <JsonLd data={localBusinessJsonLd} />
      <JsonLd data={breadcrumbJsonLd} />
      <BusinessPage />
    </>
  );
}
