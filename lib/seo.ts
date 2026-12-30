import type { Metadata } from "next";

// Canonical production origin (no trailing slash). Deliberately hardcoded
// rather than read from NEXT_PUBLIC_APP_URL: that env var is also used for
// email links and is set to http://localhost:3000 in local dev, and
// canonical/OG/sitemap URLs must always claim the one real production
// identity regardless of which environment generated the page — otherwise
// staging or a misconfigured env var would silently emit wrong canonical
// tags.
export const SITE_URL = "https://whaustralia.com";

export const SITE_NAME = "What's Happening Australia";

export const DEFAULT_OG_IMAGE = {
  url: `${SITE_URL}/og-image.png`,
  width: 1200,
  height: 630,
  alt: SITE_NAME,
};

export function absoluteUrl(path: string) {
  return `${SITE_URL}${path.startsWith("/") ? path : `/${path}`}`;
}

// The root layout now sets nothing but metadataBase - Next.js replaces a
// parent's openGraph/twitter object wholesale when a page provides its own,
// rather than merging individual fields, so a page that only overrode
// `title`/`alternates` used to keep inheriting the root's (homepage-shaped)
// openGraph/twitter untouched. Every static page should build its metadata
// through this instead, so title, canonical and OG/Twitter all agree.
export function buildMetadata({
  title,
  description,
  path,
  noindex,
  image,
  keywords,
}: {
  title: string;
  description: string;
  path: string;
  // Optional page-specific share image; defaults to the site OG image.
  image?: { url: string; width?: number; height?: number; alt?: string };
  keywords?: string[];
  // Crawlable-but-not-indexable utility pages (auth, password reset,
  // verification) — `follow: true` so Google can still reach anything
  // genuinely linked from them. Never pair this with blocking the same
  // path in robots.ts: a blocked page hides this tag from Google entirely.
  noindex?: boolean;
}): Metadata {
  const ogImage = image ?? DEFAULT_OG_IMAGE;
  return {
    title: { absolute: title },
    description,
    ...(keywords?.length && { keywords }),
    alternates: { canonical: path },
    robots: noindex ? { index: false, follow: true } : undefined,
    openGraph: {
      type: "website",
      siteName: SITE_NAME,
      title,
      description,
      url: absoluteUrl(path),
      locale: "en_AU",
      images: [ogImage],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [ogImage.url],
    },
  };
}

// ---------------------------------------------------------------------------
// Structured data (JSON-LD) helpers
//
// One consistent entity graph: the Organization and WebSite are declared
// once (by the root layout, via siteGraphJsonLd()) under stable @id URIs,
// and every other schema object on the site points at them by @id instead
// of repeating a partial, possibly disagreeing copy. Search engines and
// LLM crawlers merge nodes that share an @id, so "publisher", "provider"
// etc. all resolve to the same, complete WHA entity.
// ---------------------------------------------------------------------------

export const ORGANIZATION_ID = `${SITE_URL}/#organization`;
export const WEBSITE_ID = `${SITE_URL}/#website`;

// 500x500 square brand mark — Google wants an Organization logo at least
// 112x112, square-ish, on a crawlable URL.
export const LOGO = {
  url: `${SITE_URL}/wha/logo2.png`,
  width: 500,
  height: 500,
};

// Only profiles WHA actually controls (same two the site links to).
export const SOCIAL_PROFILES = [
  "https://www.instagram.com/whatshappening_australia",
  "https://www.facebook.com/whatshappeningaustralia",
];

export const SUPPORT_EMAIL = "support@whaustralia.com";

export const SITE_DESCRIPTION =
  "What's Happening Australia (WHA) lists events, local businesses and deals across Australia — find things to do, book local services and buy event tickets in one place.";

export const organizationRef = { "@id": ORGANIZATION_ID } as const;
export const websiteRef = { "@id": WEBSITE_ID } as const;

export function organizationJsonLd() {
  return {
    "@type": "Organization",
    "@id": ORGANIZATION_ID,
    name: SITE_NAME,
    alternateName: ["WHA", "WH Australia", "whaustralia"],
    url: SITE_URL,
    description: SITE_DESCRIPTION,
    logo: {
      "@type": "ImageObject",
      "@id": `${SITE_URL}/#logo`,
      url: LOGO.url,
      contentUrl: LOGO.url,
      width: LOGO.width,
      height: LOGO.height,
      caption: SITE_NAME,
    },
    image: { "@id": `${SITE_URL}/#logo` },
    sameAs: SOCIAL_PROFILES,
    areaServed: { "@type": "Country", name: "Australia" },
    contactPoint: {
      "@type": "ContactPoint",
      contactType: "customer support",
      email: SUPPORT_EMAIL,
      areaServed: "AU",
      availableLanguage: ["en"],
    },
  };
}

export function websiteJsonLd() {
  return {
    "@type": "WebSite",
    "@id": WEBSITE_ID,
    name: SITE_NAME,
    alternateName: "WHA",
    url: SITE_URL,
    description: SITE_DESCRIPTION,
    inLanguage: "en-AU",
    publisher: organizationRef,
    // Google retired the sitelinks search box in 2024, but SearchAction is
    // still read by other engines and assistants to learn how to search
    // the site. "search" is the query param "/" and "/search" read.
    potentialAction: {
      "@type": "SearchAction",
      target: {
        "@type": "EntryPoint",
        urlTemplate: `${SITE_URL}/search?search={search_term_string}`,
      },
      "query-input": "required name=search_term_string",
    },
  };
}

// What app/layout.tsx should render once, site-wide, in place of its two
// separate ORGANIZATION_JSON_LD / WEBSITE_JSON_LD objects:
//   <JsonLd data={siteGraphJsonLd()} />
export function siteGraphJsonLd() {
  return {
    "@context": "https://schema.org",
    "@graph": [organizationJsonLd(), websiteJsonLd()],
  };
}

export type Crumb = { name: string; path: string };

// BreadcrumbList from site-relative paths. Home is always first.
export function breadcrumbJsonLd(crumbs: Crumb[]) {
  const all: Crumb[] = [{ name: "Home", path: "/" }, ...crumbs];
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: all.map((c, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: c.name,
      item: c.path === "/" ? SITE_URL : absoluteUrl(c.path),
    })),
  };
}

// ItemList "summary" form for listing pages: just position + url (+ name),
// each item pointing at its own detail page which carries the full schema.
export function itemListJsonLd({
  name,
  path,
  items,
  max = 30,
}: {
  name: string;
  path: string;
  items: { name?: string; path: string }[];
  max?: number;
}) {
  const list = items.filter((i) => i.path).slice(0, max);
  return {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name,
    url: absoluteUrl(path),
    numberOfItems: list.length,
    itemListElement: list.map((item, i) => ({
      "@type": "ListItem",
      position: i + 1,
      url: absoluteUrl(item.path),
      ...(item.name && { name: item.name }),
    })),
  };
}

// FAQPage from plain question/answer pairs. Answers may contain simple HTML
// (Google allows <p>, <a>, <ul>, <ol>, <li>, <b>, <strong>, <i>, <em>, <br>).
// Note: Google only shows FAQ rich results for a few authoritative
// government/health sites since 2023, so this is for answer engines and
// AI assistants (which do read it), not for SERP stars.
export function faqPageJsonLd(
  faqs: { question: string; answer: string }[],
  path?: string,
) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    ...(path && { "@id": `${absoluteUrl(path)}#faq`, url: absoluteUrl(path) }),
    mainEntity: faqs.map((f) => ({
      "@type": "Question",
      name: f.question,
      acceptedAnswer: { "@type": "Answer", text: f.answer },
    })),
  };
}

// Stable @id for a business, so events (organizer) and deals (seller) can
// reference the full LocalBusiness node on the business's own page.
export function businessEntityId(slug: string) {
  return `${absoluteUrl(`/businesses/${slug}`)}#business`;
}

export function truncateText(text: string | undefined | null, max: number) {
  if (!text) return text ?? "";
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length > max ? `${clean.slice(0, max - 1).trimEnd()}…` : clean;
}

// City landing intent ("things to do in Canberra"). Only the cities the
// site's city picker actually supports (CITY_COORDS) count, so a filter
// URL like /events?city=canberra can safely be self-canonical while junk
// values fall back to the unfiltered page.
const SEO_CITIES: Record<string, string> = {
  sydney: "Sydney",
  melbourne: "Melbourne",
  brisbane: "Brisbane",
  perth: "Perth",
  adelaide: "Adelaide",
  canberra: "Canberra",
  hobart: "Hobart",
  darwin: "Darwin",
};

export function seoCity(
  param?: string | null,
): { slug: string; name: string } | null {
  const slug = (param || "").toLowerCase().trim();
  return SEO_CITIES[slug] ? { slug, name: SEO_CITIES[slug] } : null;
}
