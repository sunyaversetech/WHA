import { dehydrate, HydrationBoundary } from "@tanstack/react-query";
import BlogListingPage from "@/components/Blog/BlogListingPage";
import { buildMetadata } from "@/lib/seo";
import { getQueryClient } from "@/lib/get-query-client";
import { blogQueryKey } from "@/lib/queries/blog-query";
import { getBlogListData } from "@/server/lib/getBlogListData";
import { getBlogCategoriesData } from "@/server/lib/getBlogCategories";
import { toPlainObject } from "@/lib/serialize";

export const metadata = buildMetadata({
  title: "Blog — Stories, Guides & Local Insight | What's Happening Australia",
  description:
    "Tips for finding great local businesses, planning events, and making the most of what's happening around Australia.",
  path: "/blog",
});

type SearchParams = Record<string, string | string[] | undefined>;

function one(v: string | string[] | undefined): string {
  return Array.isArray(v) ? (v[0] ?? "") : (v ?? "");
}

export default async function BlogPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const sp = await searchParams;
  const params = {
    page: one(sp.page),
    per_page: one(sp.per_page),
    category: one(sp.category),
    search: one(sp.search),
  };

  const queryClient = getQueryClient();
  const [blogData, categoriesData] = await Promise.all([
    getBlogListData(params),
    getBlogCategoriesData(),
  ]);
  queryClient.setQueryData(blogQueryKey(params), toPlainObject(blogData));
  queryClient.setQueryData(["blogCategories"], toPlainObject(categoriesData));

  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <BlogListingPage />
    </HydrationBoundary>
  );
}
