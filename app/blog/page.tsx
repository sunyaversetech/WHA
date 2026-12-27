import type { Metadata } from "next";
import BlogListingPage from "@/components/Blog/BlogListingPage";
import JsonLd from "@/components/SEO/JsonLd";
import {
  absoluteUrl,
  breadcrumbJsonLd,
  buildMetadata,
  itemListJsonLd,
  organizationRef,
  SITE_NAME,
  websiteRef,
} from "@/lib/seo";
import { getBlogListData } from "@/server/lib/getBlogListData";
import { getBlogCategoriesData } from "@/server/lib/getBlogCategories";
import { getReadingMinutes } from "@/components/Blog/data";
import { toPlainObject } from "@/lib/serialize";
import type { BlogType } from "@/services/blog.service";

type SearchParams = Record<string, string | string[] | undefined>;
type Props = { searchParams: Promise<SearchParams> };

function one(v: string | string[] | undefined): string {
  return Array.isArray(v) ? (v[0] ?? "") : (v ?? "");
}

const BLOG_DESCRIPTION =
  "Guides to things to do across Australia — what's on this weekend, free and family-friendly ideas, festivals and local tips — plus advice for local businesses.";

function listPath(category: string, page: number) {
  const params = new URLSearchParams();
  if (category) params.set("category", category);
  if (page > 1) params.set("page", String(page));
  const qs = params.toString();
  return `/blog${qs ? `?${qs}` : ""}`;
}

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const sp = await searchParams;
  const category = one(sp.category).trim();
  const page = Math.max(1, parseInt(one(sp.page), 10) || 1);
  const pageSuffix = page > 1 ? ` — Page ${page}` : "";

  // Topic and page views are real, distinct listings, so each one is
  // self-canonical (pointing them all at /blog would hide older posts'
  // only crawl path). Search results (?search=) aren't worth indexing.
  const meta = buildMetadata({
    title: category
      ? `${category} — Stories & Guides${pageSuffix} | ${SITE_NAME}`
      : `WHA Stories — Things to Do & Local Guides for Australia${pageSuffix} | ${SITE_NAME}`,
    description: category
      ? `${category} stories and guides from What's Happening Australia: things to do, what's on and local tips across Australia.`
      : BLOG_DESCRIPTION,
    path: listPath(category, page),
    noindex: !!one(sp.search),
  });
  return meta;
}

export default async function BlogPage({ searchParams }: Props) {
  const sp = await searchParams;
  const category = one(sp.category).trim();
  const page = Math.max(1, parseInt(one(sp.page), 10) || 1);
  const params = {
    page: String(page),
    per_page: one(sp.per_page),
    category,
    search: one(sp.search),
  };

  // Degrade to an empty listing (not a 500) if the DB is unreachable.
  let blogs: BlogType[] = [];
  let pagination: { current_page: number; last_page: number; total_number: number } | undefined;
  let categories: string[] = [];
  try {
    const [blogData, categoriesData] = await Promise.all([
      getBlogListData(params),
      getBlogCategoriesData(),
    ]);
    blogs = toPlainObject(blogData.data) as unknown as BlogType[];
    pagination = blogData.pagination;
    categories = (categoriesData.data as string[]) ?? [];
  } catch (err) {
    console.error("BlogPage: DB fetch failed, rendering empty listing", err);
  }
  const minutes = await getReadingMinutes(blogs.map((b) => b._id));

  const path = listPath(category, page);
  const crumbs = [{ name: "Stories", path: "/blog" }];
  if (category) crumbs.push({ name: category, path: listPath(category, 1) });

  const collectionJsonLd = {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    "@id": `${absoluteUrl(path)}#webpage`,
    url: absoluteUrl(path),
    name: category ? `${category} — WHA Stories` : "WHA Stories",
    description: BLOG_DESCRIPTION,
    inLanguage: "en-AU",
    isPartOf: websiteRef,
    publisher: organizationRef,
    mainEntity: {
      "@type": "Blog",
      "@id": `${absoluteUrl("/blog")}#blog`,
      name: "WHA Stories",
      url: absoluteUrl("/blog"),
      publisher: organizationRef,
      inLanguage: "en-AU",
    },
  };

  return (
    <>
      <JsonLd data={collectionJsonLd} />
      <JsonLd data={breadcrumbJsonLd(crumbs)} />
      {blogs.length > 0 && (
        <JsonLd
          data={itemListJsonLd({
            name: category ? `${category} stories` : "Latest stories",
            path,
            items: blogs.map((b) => ({ name: b.title, path: `/blog/${b.slug}` })),
          })}
        />
      )}
      <BlogListingPage
        blogs={blogs}
        pagination={pagination}
        categories={categories}
        category={category}
        page={page}
        minutes={minutes}
      />
    </>
  );
}
