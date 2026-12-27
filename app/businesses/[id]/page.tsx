import type { Metadata } from "next";
import { absoluteUrl, breadcrumbJsonLd, businessEntityId, DEFAULT_OG_IMAGE, SITE_NAME } from "@/lib/seo";
import { deriveAddressRegion, extractAuStateFromCity } from "@/lib/au-address";
import JsonLd from "@/components/SEO/JsonLd";
import BusinessPage from "@/components/Business/SingleBusinessPage/SingleBusinessPage";
import { getBusiness } from "./get-business";
import { getBusinessSeoExtras } from "@/components/SEO/business-extras";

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

  const extras = await getBusinessSeoExtras(business._id);
  const place = business.city_name || business.location || business.city;
  const category = business.business_category?.trim();
  // "Name — Barber in Canberra": category + city is how people search for
  // a local business they don't know by name yet.
  const title = [
    business.business_name,
    [category, place].filter(Boolean).join(" in "),
  ]
    .filter(Boolean)
    .join(" — ");
  const description = truncate(
    business.seo_description?.trim() ||
      extras.about?.trim() ||
      `${business.business_name}${category ? `, ${category.toLowerCase()}` : ""}${
        place ? ` in ${place}` : ""
      }. See services, prices, opening hours and reviews, and book online on What's Happening Australia.`,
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
  // Not-found decision already happened in layout.tsx (must run there,
  // outside loading.tsx's Suspense boundary) — this is the same
  // cache()-deduped call, so it doesn't re-query.
  const business = await getBusiness(id);

  if (!business || business.isblocked || business.deletedAt) {
    return <BusinessPage />;
  }

  const url = absoluteUrl(`/businesses/${business.slug || id}`);

  const place = business.city_name || business.location || business.city;
  // No standalone "/businesses" hub page exists — the home page is the
  // canonical business-discovery surface ("/search" canonicalises to it),
  // so the trail is just Home › Business.
  const breadcrumbs = breadcrumbJsonLd([
    { name: business.business_name, path: `/businesses/${business.slug || id}` },
  ]);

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

  // A mobile business travels to customers, so its stored "location" is a
  // base area, not a street address customers should visit.
  const extras = await getBusinessSeoExtras(business._id);
  const isVenue = extras.mode !== "mobile";
  const sameAs = [extras.website, extras.instagram].filter(
    (u: unknown): u is string => typeof u === "string" && /^https?:\/\//.test(u),
  );
  // Ratings only ever come from real stored reviews (rating_avg and
  // review_count are maintained from the reviews collection, and the
  // reviews themselves are shown on this page). No reviews, no rating.
  const aggregateRating =
    typeof extras.rating_avg === "number" && (extras.review_count ?? 0) > 0
      ? {
          "@type": "AggregateRating",
          ratingValue: extras.rating_avg,
          reviewCount: extras.review_count,
          bestRating: 5,
          worstRating: 1,
        }
      : undefined;

  const localBusinessJsonLd = {
    "@context": "https://schema.org",
    "@type": CATEGORY_SCHEMA_TYPE[business.business_category?.toLowerCase()] || "LocalBusiness",
    "@id": businessEntityId(business.slug || id),
    name: business.business_name,
    description:
      business.seo_description?.trim() ||
      `${business.business_name}${place ? ` in ${place}` : ""}${
        business.business_category ? ` — ${business.business_category}` : ""
      }.`,
    image: business.image || DEFAULT_OG_IMAGE.url,
    url,
    ...(business.phone_number && { telephone: business.phone_number }),
    ...(sameAs.length && { sameAs }),
    ...(aggregateRating && { aggregateRating }),
    ...(place && {
      address: {
        "@type": "PostalAddress",
        ...(isVenue &&
          business.location &&
          business.location !== place && { streetAddress: business.location }),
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
      <JsonLd data={breadcrumbs} />
      <BusinessPage />
    </>
  );
}
