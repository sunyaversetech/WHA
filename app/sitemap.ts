import type { MetadataRoute } from "next";
import { connectToDb } from "@/lib/db";
import Event from "@/server/models/Event.model";
import { Deal } from "@/server/models/DealSchema.model";
import Business from "@/server/models/Business.model";
import { withPublicVisibility } from "@/server/lib/businessSetup";
import { Blog } from "@/server/models/Blog.model";
import { SITE_URL } from "@/lib/seo";
import { getEventCalendarDate } from "@/lib/event-date";

// Regenerate at most once an hour — new events/deals/businesses get picked
// up without needing a full redeploy, without hitting the DB on every crawl.
export const revalidate = 3600;

const slugify = (s: string) => s?.toLowerCase().replace(/[^a-z0-9]/g, "") ?? "";
// Pre-backfill safety net: a deal/business created before the slug field
// existed and not yet covered by scripts/backfill-slugs.js.

// Known test/demo content that shouldn't be crawled or indexed, kept here
// until it has a real "test content" flag in the DB. The date filter below
// already excludes most of these once they're in the past.
const EXCLUDED_EVENT_SLUGS = new Set(["houseparty"]);

const STATIC_ROUTES = [
  { url: "", changeFrequency: "daily", priority: 1 },
  { url: "/events", changeFrequency: "hourly", priority: 0.9 },
  { url: "/privacy-policy", changeFrequency: "yearly", priority: 0.2 },
  { url: "/terms-and-conditions", changeFrequency: "yearly", priority: 0.2 },
  { url: "/terms-of-service", changeFrequency: "yearly", priority: 0.2 },
] as const;

// Sydney-local "today" as YYYY-MM-DD, matching the format dateRange.from/to
// is stored in going forward (see lib/event-date.ts) — a plain string
// comparison against that format sorts correctly without reparsing dates.
function todaySydney(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Sydney" }).format(new Date());
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const today = todaySydney();

  // connectToDb() swallows its own connection errors instead of throwing
  // (lib/db.ts) — a transient DB hiccup otherwise surfaces as an uncaught
  // Mongoose buffering-timeout error here, which previously crashed the
  // *entire build* (this route is statically generated). Degrade to just
  // the static routes rather than fail the whole sitemap/deploy.
  let events: any[] = [];
  let deals: any[] = [];
  let businesses: any[] = [];
  let blogs: any[] = [];
  try {
    await connectToDb();
    [events, deals, businesses, blogs] = await Promise.all([
      Event.find({ archived: { $ne: true } }, "slug updatedAt dateRange").lean(),
      Deal.find({ valid_till: { $gte: new Date() } }, "_id slug title updatedAt").lean(),
      Business.find(
        withPublicVisibility({ category: "business", isblocked: { $ne: true }, deletedAt: null }),
        "business_name slug updatedAt",
      ).lean(),
      Blog.find({ status: "published" }, "slug updated_at").lean(),
    ]);
  } catch (err) {
    console.error("sitemap: DB fetch failed, falling back to static routes only", err);
    return STATIC_ROUTES.map((entry) => ({ ...entry, url: `${SITE_URL}${entry.url}` }));
  }

  // Upcoming only — a past event's "to" (or "from" if it has no end date)
  // sorts before today's YYYY-MM-DD string. Also drops known test content.
  const upcomingEvents = events.filter((e: any) => {
    if (!e.slug || EXCLUDED_EVENT_SLUGS.has(e.slug)) return false;
    const referenceDate = getEventCalendarDate(e.dateRange?.to) ?? getEventCalendarDate(e.dateRange?.from);
    // No usable date at all (bad legacy data) — safer to leave it out of
    // the sitemap than guess it's current.
    return referenceDate !== null && referenceDate >= today;
  });

  const eventEntries: MetadataRoute.Sitemap = upcomingEvents.map((e: any) => ({
    url: `${SITE_URL}/events/${e.slug}`,
    lastModified: e.updatedAt,
    changeFrequency: "weekly",
    priority: 0.7,
  }));

  const dealEntries: MetadataRoute.Sitemap = deals.map((d: any) => ({
    url: `${SITE_URL}/deals/${d.slug || slugify(d.title) || d._id}`,
    lastModified: d.updatedAt,
    changeFrequency: "weekly",
    priority: 0.7,
  }));

  const businessEntries: MetadataRoute.Sitemap = businesses
    .filter((b: any) => b.business_name)
    .map((b: any) => ({
      url: `${SITE_URL}/businesses/${b.slug || slugify(b.business_name)}`,
      lastModified: b.updatedAt,
      changeFrequency: "weekly",
      priority: 0.6,
    }));

  const blogEntries: MetadataRoute.Sitemap = blogs
    .filter((b: any) => b.slug)
    .map((b: any) => ({
      url: `${SITE_URL}/blog/${b.slug}`,
      lastModified: b.updated_at,
      changeFrequency: "weekly",
      priority: 0.6,
    }));

  const newest = (dates: (Date | string | undefined)[]) =>
    dates.filter(Boolean).sort((a, b) => new Date(b!).getTime() - new Date(a!).getTime())[0];

  const staticEntries: MetadataRoute.Sitemap = STATIC_ROUTES.map((entry) => {
    if (entry.url === "/events") {
      return { ...entry, url: `${SITE_URL}${entry.url}`, lastModified: newest(upcomingEvents.map((e: any) => e.updatedAt)) };
    }
    return { ...entry, url: `${SITE_URL}${entry.url}` };
  });

  // /deals and /blog are only worth listing once they have content —
  // otherwise they're "No deals found" / an empty index, not worth a crawl.
  const dealsHubEntry: MetadataRoute.Sitemap =
    deals.length > 0
      ? [
          {
            url: `${SITE_URL}/deals`,
            changeFrequency: "hourly",
            priority: 0.9,
            lastModified: newest(deals.map((d: any) => d.updatedAt)),
          },
        ]
      : [];

  const blogHubEntry: MetadataRoute.Sitemap =
    blogs.length > 0
      ? [
          {
            url: `${SITE_URL}/blog`,
            changeFrequency: "daily",
            priority: 0.8,
            lastModified: newest(blogs.map((b: any) => b.updated_at)),
          },
        ]
      : [];

  return [
    ...staticEntries,
    ...dealsHubEntry,
    ...blogHubEntry,
    ...eventEntries,
    ...dealEntries,
    ...businessEntries,
    ...blogEntries,
  ];
}
