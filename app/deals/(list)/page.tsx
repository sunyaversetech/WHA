import { dehydrate, HydrationBoundary } from "@tanstack/react-query";
import ExplorePage from "@/components/Site2026/explore/ExplorePage";
import { buildMetadata, SITE_NAME } from "@/lib/seo";
import { getQueryClient } from "@/lib/get-query-client";
import { dealsQueryKey } from "@/lib/queries/deals-query";
import { getDealsListData } from "@/server/lib/getDealsListData";
import { toPlainObject } from "@/lib/serialize";

export const metadata = buildMetadata({
  title: `Deals | ${SITE_NAME}`,
  description:
    "Find the best deals and offers from Nepali-owned businesses across Australia.",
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

  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <ExplorePage mode="deals" />
    </HydrationBoundary>
  );
}
