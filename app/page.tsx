import { redirect } from "next/navigation";
import { unstable_cache } from "next/cache";
import HomePage from "@/components/Site2026/home/HomePage";
// Old marketing landing page — kept for future reference, not deleted.
// import LandingPage from "@/components/LandingPage/LandingPage";
import { buildMetadata, seoCity } from "@/lib/seo";
import { getBusinessListData } from "@/server/lib/getBusinessListData";
import { getEventsListData } from "@/server/lib/getEventsListData";
import { toPlainObject } from "@/lib/serialize";

export const metadata = buildMetadata({
  title: "What's Happening Australia — Events & Things to Do",
  description:
    "Things to do in Canberra, Sydney and across Australia: concerts, festivals, Nepali and multicultural community events, local businesses to book, and deals.",
  path: "/",
});

type SearchParams = Record<string, string | string[] | undefined>;

function one(v: string | string[] | undefined): string {
  return Array.isArray(v) ? (v[0] ?? "") : (v ?? "");
}

// "/" used to render the search/listing page, so older links (and the old
// search bar) point here with search filters. Those now belong to Explore
// (/search) — send them there with every parameter intact. A bare "/" or
// "/?city=…" is the What's On home page.
const SEARCH_PARAMS = [
  "search", "service", "category", "community", "tab", "lat", "lng",
  "radius", "swLat", "swLng", "neLat", "neLng", "from", "to", "date", "time",
];

const EMPTY = { category: "", search: "", community: "", lat: "", lng: "", radius: "" };

// A database hiccup shouldn't take the home page down: each list falls
// back to empty, and the page simply leaves those sections out.
async function loadHomeData(city: string) {
  const [businessData, eventsData] = await Promise.all([
    getBusinessListData({ ...EMPTY, service: "", city, swLat: "", swLng: "", neLat: "", neLng: "" }),
    getEventsListData({ ...EMPTY, city, from: "", to: "" }),
  ]);
  return {
    events: toPlainObject(eventsData.data ?? []),
    businesses: toPlainObject(businessData.data ?? []),
  };
}

// The two list queries are the slow part of this page, and they are the
// same for every visitor to a given city — so keep the result for five
// minutes instead of asking the database on every request. A failed load
// throws, so it is never stored. The page itself stays dynamic (it reads
// searchParams); only the data is cached.
const loadHomeDataCached = unstable_cache(loadHomeData, ["home-data"], { revalidate: 300 });

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const sp = await searchParams;
  if (SEARCH_PARAMS.some((k) => one(sp[k]))) {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(sp)) {
      const value = one(v);
      if (value) qs.set(k, value);
    }
    redirect(`/search?${qs.toString()}`);
  }

  const city = one(sp.city);
  // Only the bare page and the supported cities share a cached copy; any
  // other ?city= value is loaded directly, so junk values can't fill the cache.
  const cacheable = !city || seoCity(city) !== null;
  const { events, businesses } = await (cacheable
    ? loadHomeDataCached(city.toLowerCase().trim())
    : loadHomeData(city)
  ).catch(() => ({ events: [], businesses: [] }));

  return <HomePage city={city} events={events} businesses={businesses} />;
  // return <LandingPage />;
}
