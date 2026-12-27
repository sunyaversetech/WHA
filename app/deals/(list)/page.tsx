import { dehydrate, HydrationBoundary } from "@tanstack/react-query";
import ExplorePage from "@/components/Site2026/explore/ExplorePage";
import JsonLd from "@/components/SEO/JsonLd";
import { breadcrumbJsonLd, buildMetadata, itemListJsonLd, SITE_NAME } from "@/lib/seo";
import { getQueryClient } from "@/lib/get-query-client";
import { dealsQueryKey } from "@/lib/queries/deals-query";
import { getDealsListData } from "@/server/lib/getDealsListData";
import { toPlainObject } from "@/lib/serialize";

export const metadata = buildMetadata({
  title: `Local Deals & Discounts in Australia | ${SITE_NAME}`,
  description:
    "Current deals and discounts from local businesses across Australia — food, beauty, services and more. Redeem offers near you on What's Happening Australia.",
  path: "/deals",
});

type SearchParams = Record<string, string | string[] | undefined>;

function one(v: string | string[] | undefined): string {
  return Array.isArray(v) ? (v[0] ?? "") : (v ?? "");
}

export default async function DealsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const sp = await searchParams;
  const params = {
    category: one(sp.category),
    search: one(sp.search),
    from: one(sp.from),
    to: one(sp.to),
    city: one(sp.city),
  };

  const queryClient = getQueryClient();
  const data = await getDealsListData(params);
  queryClient.setQueryData(dealsQueryKey(params), toPlainObject(data));

  const listItems = (Array.isArray(data?.data) ? data.data : [])
    .filter((d: any) => d?.slug)
    .map((d: any) => ({ name: d.title, path: `/deals/${d.slug}` }));

  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <JsonLd data={breadcrumbJsonLd([{ name: "Deals", path: "/deals" }])} />
      {listItems.length > 0 && (
        <JsonLd data={itemListJsonLd({ name: "Current deals", path: "/deals", items: listItems })} />
      )}
      <ExplorePage mode="deals" />
    </HydrationBoundary>
  );
}
