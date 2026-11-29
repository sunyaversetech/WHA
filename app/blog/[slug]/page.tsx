import type { Metadata } from "next";
import { cache } from "react";
import { dehydrate, HydrationBoundary } from "@tanstack/react-query";
import { getBlogBySlugData } from "@/server/lib/getBlogBySlug";
import { absoluteUrl, SITE_URL, SITE_NAME, DEFAULT_OG_IMAGE } from "@/lib/seo";
import { getQueryClient } from "@/lib/get-query-client";
import { toPlainObject } from "@/lib/serialize";
import JsonLd from "@/components/SEO/JsonLd";
import BlogDetailPage from "@/components/Blog/BlogDetailPage";

type Props = { params: Promise<{ slug: string }> };

function truncate(text: string, max: number) {
  if (!text) return text;
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

// cache() dedupes this within a single request — generateMetadata and the
// page body both call it, so the DB is only hit once. Same graceful-
// degradation reasoning as app/businesses/[id]/page.tsx's getBusiness().
const getBlog = cache(async (slug: string) => {
  try {
    return await getBlogBySlugData(slug);
  } catch (err) {
    console.error(`getBlog(${slug}): DB fetch failed, degrading gracefully`, err);
    return undefined;
  }
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const blog = await getBlog(slug);

  if (blog === null) {
    return { title: "Blog post not found", robots: { index: false, follow: false } };
  }
  if (!blog) return {};

  const title = `${blog.title} | ${SITE_NAME} Blog`;
  const description = truncate(
    blog.seo_description?.trim() || blog.excerpt?.trim() || blog.title,
    160,
  );
  const url = absoluteUrl(`/blog/${blog.slug}`);
  const image = blog.coverImage
    ? { url: blog.coverImage, alt: blog.title }
    : DEFAULT_OG_IMAGE;

  return {
    title,
    description,
    keywords: blog.seo_keywords?.length > 0 ? blog.seo_keywords : blog.tags,
    alternates: { canonical: url },
    openGraph: {
      type: "article",
      title,
      description,
      url,
      images: [image],
      publishedTime: blog.publishedAt,
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [image.url],
    },
  };
}

export default async function Page({ params }: Props) {
  const { slug } = await params;
  const blog = await getBlog(slug);

  const queryClient = getQueryClient();
  if (blog) {
    queryClient.setQueryData(
      ["blog", slug],
      toPlainObject({
        status: 200,
        message: "Blog retrieved successfully",
        error: null,
        data: blog,
      }),
    );
  }

  if (!blog) {
    return (
      <HydrationBoundary state={dehydrate(queryClient)}>
        <BlogDetailPage slug={slug} />
      </HydrationBoundary>
    );
  }

  const url = absoluteUrl(`/blog/${blog.slug}`);
  const breadcrumbJsonLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: SITE_URL },
      { "@type": "ListItem", position: 2, name: "Blog", item: `${SITE_URL}/blog` },
      { "@type": "ListItem", position: 3, name: blog.title, item: url },
    ],
  };
  const blogPostingJsonLd = {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: blog.title,
    description: blog.seo_description?.trim() || blog.excerpt?.trim(),
    image: blog.coverImage || DEFAULT_OG_IMAGE.url,
    datePublished: blog.publishedAt,
    dateModified: blog.updated_at,
    author: { "@type": "Person", name: blog.author?.name || SITE_NAME },
    url,
  };

  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <JsonLd data={blogPostingJsonLd} />
      <JsonLd data={breadcrumbJsonLd} />
      <BlogDetailPage slug={slug} />
    </HydrationBoundary>
  );
}
