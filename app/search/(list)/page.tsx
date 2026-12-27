import { dehydrate, HydrationBoundary } from "@tanstack/react-query";
import ExplorePage from "@/components/Site2026/explore/ExplorePage";
import { buildMetadata } from "@/lib/seo";
import { getQueryClient } from "@/lib/get-query-client";
import { businessQueryKey } from "@/lib/queries/business-query";
import { eventsQueryKey } from "@/lib/queries/events-query";
import { getBusinessListData } from "@/server/lib/getBusinessListData";
import { getEventsListData } from "@/server/lib/getEventsListData";
import { toPlainObject } from "@/lib/serialize";

// Explore: its own page now ("/" is the What's On home page), so it is
// canonical to itself.
export const metadata = buildMetadata({
  title: "Explore Events, Places & Deals in Australia | What's Happening Australia",
  description:
    "Search events, local businesses and deals across Australia: filter by city, date and category, then book or buy tickets on WHA.",
  path: "/search",
});

type SearchParams = Record<string, string | string[] | undefined>;

function one(v: string | string[] | undefined): string {
  return Array.isArray(v) ? (v[0] ?? "") : (v ?? "");
}

export default async function BusinessesPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  // Explore (2026 design) shows events and services together by default,
  // so both lists are prefetched; the React Query keys match the client
  // hooks in components/Site2026/explore/data.ts.
  const sp = await searchParams;
  const businessParams = {
    category: one(sp.category),
    search: one(sp.search),
    service: one(sp.service),
    city: one(sp.city),
    community: one(sp.community),
    lat: one(sp.lat),
    lng: one(sp.lng),
    radius: one(sp.radius),
    swLat: one(sp.swLat),
    swLng: one(sp.swLng),
    neLat: one(sp.neLat),
    neLng: one(sp.neLng),
  };
  const eventsParams = {
    category: one(sp.category),
    search: one(sp.search),
    city: one(sp.city),
    community: one(sp.community),
    from: one(sp.from),
    to: one(sp.to),
    lat: one(sp.lat),
    lng: one(sp.lng),
    radius: one(sp.radius),
  };

  const queryClient = getQueryClient();
  const [businessData, eventsData] = await Promise.all([
    getBusinessListData(businessParams),
    getEventsListData(eventsParams),
  ]);
  queryClient.setQueryData(businessQueryKey(businessParams), toPlainObject(businessData));
  queryClient.setQueryData(eventsQueryKey(eventsParams), toPlainObject(eventsData));

  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <ExplorePage mode="search" />
    </HydrationBoundary>
  );
}
