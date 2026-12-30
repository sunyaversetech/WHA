import { dehydrate, HydrationBoundary } from "@tanstack/react-query";
import ExplorePage from "@/components/Site2026/explore/ExplorePage";
import type { Metadata } from "next";
import JsonLd from "@/components/SEO/JsonLd";
import Faq from "@/components/SEO/Faq";
import { cityFaq } from "@/components/SEO/faq-content";
import { breadcrumbJsonLd, buildMetadata, itemListJsonLd, seoCity, SITE_NAME } from "@/lib/seo";
import { getQueryClient } from "@/lib/get-query-client";
import { eventsQueryKey } from "@/lib/queries/events-query";
import { getEventsListData } from "@/server/lib/getEventsListData";
import { toPlainObject } from "@/lib/serialize";

// "/events?city=canberra" is a real city landing page ("things to do in
// Canberra") and is self-canonical; every other filter combination
// canonicalises to the city page or plain "/events".
export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<Metadata> {
  const sp = await searchParams;
  const city = seoCity(Array.isArray(sp.city) ? sp.city[0] : sp.city);
  if (city) {
    return buildMetadata({
      title: `Things to Do in ${city.name} This Weekend — Events & Tickets | ${SITE_NAME}`,
      description: `What's on in ${city.name}: upcoming concerts, festivals, community and cultural events, with dates, venues and tickets. Find something to do this weekend.`,
      path: `/events?city=${city.slug}`,
    });
  }
  return buildMetadata({
    title: `Events & Things to Do in Australia This Week | ${SITE_NAME}`,
    description:
      "Upcoming events across Australia — concerts, festivals, community and cultural events in Canberra, Sydney and beyond. See what's on this weekend and get tickets.",
    path: "/events",
  });
}

type SearchParams = Record<string, string | string[] | undefined>;

function one(v: string | string[] | undefined): string {
  return Array.isArray(v) ? (v[0] ?? "") : (v ?? "");
}

export default async function EventsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  // Reading searchParams here makes this route dynamic (one DB hit per
  // visit instead of a build-time static page) - the trade-off is
  // necessary: this is also what lets EventsPageClient's own
  // useSearchParams() calls (ExplorePage) render their real content immediately during
  // SSR instead of needing a Suspense fallback (that requirement only
  // applies to routes attempting static generation; a genuinely dynamic
  // route has real params available synchronously, so nothing suspends).
  const sp = await searchParams;
  const params = {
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
  const data = await getEventsListData(params);
  queryClient.setQueryData(eventsQueryKey(params), toPlainObject(data));

  const city = seoCity(params.city);
  const listPath = city ? `/events?city=${city.slug}` : "/events";
  const listItems = (Array.isArray(data?.data) ? data.data : [])
    .filter((e: any) => e?.slug)
    .map((e: any) => ({ name: e.title, path: `/events/${e.slug}` }));

  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <JsonLd
        data={breadcrumbJsonLd([
          { name: "Events", path: "/events" },
          ...(city ? [{ name: city.name, path: listPath }] : []),
        ])}
      />
      {listItems.length > 0 && (
        <JsonLd
          data={itemListJsonLd({
            name: city ? `Upcoming events in ${city.name}` : "Upcoming events in Australia",
            path: listPath,
            items: listItems,
          })}
        />
      )}
      <ExplorePage mode="events" />
      {city && (
        <div className="mx-auto w-full max-w-[1280px] px-[clamp(20px,4vw,56px)] pb-24 pt-16">
          <Faq items={cityFaq(city.name)} path={listPath} />
        </div>
      )}
    </HydrationBoundary>
  );
}
