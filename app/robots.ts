import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/seo";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      // Only paths that must never be crawled at all — pure app internals
      // with no content value even to inspect. Everything else that
      // shouldn't be indexed (auth, password reset, verification, blocked,
      // unauthorized) uses a `noindex, follow` meta tag instead: Google
      // can't see a noindex tag on a page it's blocked from crawling, so
      // those two controls must never overlap on the same URL.
      disallow: [
        "/dashboard",
        "/dashboard/",
        "/super-admin",
        "/super-admin/",
        "/api/",
        "/activity",
        "/favorites",
        "/checkout/",
      ],
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
