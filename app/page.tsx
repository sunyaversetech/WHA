import { redirect } from "next/navigation";
import HomePage from "@/components/Site2026/home/HomePage";
// Old marketing landing page — kept for future reference, not deleted.
// import LandingPage from "@/components/LandingPage/LandingPage";
import { buildMetadata } from "@/lib/seo";
import { getBusinessListData } from "@/server/lib/getBusinessListData";
import { getEventsListData } from "@/server/lib/getEventsListData";
import { toPlainObject } from "@/lib/serialize";

export const metadata = buildMetadata({
  title: "Nepali Events & Businesses in Australia | What's Happening Australia",
  description:
    "Discover upcoming Nepali concerts, festivals and community events near you, plus Nepali-owned businesses and deals across Australia.",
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
  const empty = { category: "", search: "", community: "", lat: "", lng: "", radius: "" };

  // A database hiccup shouldn't take the home page down: each list falls
  // back to empty, and the page simply leaves those sections out.
  const [businessData, eventsData] = await Promise.all([
    getBusinessListData({ ...empty, service: "", city, swLat: "", swLng: "", neLat: "", neLng: "" }).catch(() => ({ data: [] })),
    getEventsListData({ ...empty, city, from: "", to: "" }).catch(() => ({ data: [] })),
  ]);

  return (
    <HomePage
      city={city}
      events={toPlainObject(eventsData.data ?? [])}
      businesses={toPlainObject(businessData.data ?? [])}
    />
  );
  // return <LandingPage />;
}
