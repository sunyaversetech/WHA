import type { Metadata } from "next";
import { cache } from "react";
import { notFound } from "next/navigation";
import Link from "next/link";
import { getBlogBySlugData } from "@/server/lib/getBlogBySlug";
import {
  absoluteUrl,
  breadcrumbJsonLd,
  faqPageJsonLd,
  LOGO,
  ORGANIZATION_ID,
  SITE_NAME,
  SITE_URL,
  truncateText,
  websiteRef,
} from "@/lib/seo";
import { toPlainObject } from "@/lib/serialize";
import JsonLd from "@/components/SEO/JsonLd";
import BlogDetailPage from "@/components/Blog/BlogDetailPage";
import { absoluteImageUrl, prepareBlogContent, toIsoDate } from "@/components/Blog/content";
import type { BlogType } from "@/services/blog.service";

type Props = { params: Promise<{ slug: string }> };

// cache() dedupes this within a single request — generateMetadata and the
// page body both call it, so the DB is only hit once. undefined = DB error
// (degrade gracefully), null = no such published post (404).
const getBlog = cache(async (slug: string): Promise<BlogType | null | undefined> => {
  try {
    const blog = await getBlogBySlugData(slug);
    return blog ? (toPlainObject(blog) as unknown as BlogType) : null;
  } catch (err) {
    console.error(`getBlog(${slug}): DB fetch failed, degrading gracefully`, err);
    return undefined;
  }
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const blog = await getBlog(slug);

  if (blog === null) {
    return { title: "Story not found", robots: { index: false, follow: false } };
  }
  if (!blog) return {};

  const title = `${blog.title} | WHA Stories`;
  const description = truncateText(blog.seo_description?.trim() || blog.excerpt?.trim() || blog.title, 160);
  const url = absoluteUrl(`/blog/${blog.slug}`);
  const image = { url: absoluteImageUrl(blog.coverImage), alt: blog.title };
  const keywords = blog.seo_keywords?.length ? blog.seo_keywords : blog.tags;

  return {
    title: { absolute: title },
    description,
    keywords,
    alternates: { canonical: url },
    // An admin previewing a draft gets the page, but it must never be indexed.
    robots: blog.status === "published" ? undefined : { index: false, follow: false },
    authors: [{ name: blog.author?.name || SITE_NAME }],
    category: blog.category,
    openGraph: {
      type: "article",
      siteName: SITE_NAME,
      locale: "en_AU",
      title: blog.title,
      description,
      url,
      images: [image],
      publishedTime: toIsoDate(blog.publishedAt),
      modifiedTime: toIsoDate(blog.updated_at),
      section: blog.category,
      tags: blog.tags,
      authors: [blog.author?.name || SITE_NAME],
    },
    twitter: {
      card: "summary_large_image",
      title: blog.title,
      description,
      images: [image.url],
    },
  };
}

export default async function Page({ params }: Props) {
  const { slug } = await params;
  const blog = await getBlog(slug);

  if (blog === null) notFound();

  if (!blog) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center px-6 pt-28 text-center">
        <p className="font-display text-3xl font-extrabold text-wha-navy">We couldn&apos;t load this story</p>
        <p className="mt-2 text-wha-ink-2">Please try again in a moment.</p>
        <Link href="/blog" className="mt-6 text-sm font-bold text-wha-blue-dark">
          ‹ All stories
        </Link>
      </div>
    );
  }

  const { html, toc, faq, wordCount, readingMinutes } = prepareBlogContent(blog.content || "");
  const path = `/blog/${blog.slug}`;
  const url = absoluteUrl(path);
  const description = truncateText(blog.seo_description?.trim() || blog.excerpt?.trim() || blog.title, 300);

  const blogPostingJsonLd = {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    "@id": `${url}#article`,
    mainEntityOfPage: { "@type": "WebPage", "@id": url, url, isPartOf: websiteRef },
    url,
    // Google truncates headlines past ~110 characters in rich results.
    headline: truncateText(blog.title, 110),
    name: blog.title,
    description,
    image: [absoluteImageUrl(blog.coverImage)],
    datePublished: toIsoDate(blog.publishedAt || blog.created_at),
    dateModified: toIsoDate(blog.updated_at || blog.publishedAt || blog.created_at),
    author: blog.author?.name
      ? { "@type": "Person", name: blog.author.name, worksFor: { "@id": ORGANIZATION_ID } }
      : { "@type": "Organization", "@id": ORGANIZATION_ID, name: SITE_NAME, url: SITE_URL },
    // The full Organization node comes from the site-wide graph; the name,
    // url and logo are repeated here so the article validates on its own.
    publisher: {
      "@type": "Organization",
      "@id": ORGANIZATION_ID,
      name: SITE_NAME,
      url: SITE_URL,
      logo: { "@type": "ImageObject", url: LOGO.url, width: LOGO.width, height: LOGO.height },
    },
    isPartOf: { "@type": "Blog", "@id": `${absoluteUrl("/blog")}#blog`, name: "WHA Stories" },
    inLanguage: "en-AU",
    ...(blog.category && { articleSection: blog.category }),
    ...((blog.seo_keywords?.length || blog.tags?.length) && {
      keywords: (blog.seo_keywords?.length ? blog.seo_keywords : blog.tags).join(", "),
    }),
    wordCount,
    timeRequired: `PT${readingMinutes}M`,
    // Lets assistants with text-to-speech/summaries find the direct answer
    // (first paragraph) and the section headings.
    speakable: { "@type": "SpeakableSpecification", cssSelector: ["#post-title", ".wha-story-body > p:first-child"] },
    spatialCoverage: { "@type": "Country", name: "Australia" },
  };

  const crumbs = [{ name: "Stories", path: "/blog" }];
  if (blog.category) crumbs.push({ name: blog.category, path: `/blog?${new URLSearchParams({ category: blog.category })}` });
  crumbs.push({ name: blog.title, path });

  return (
    <>
      <JsonLd data={blogPostingJsonLd} />
      <JsonLd data={breadcrumbJsonLd(crumbs)} />
      {faq.length > 0 && <JsonLd data={faqPageJsonLd(faq, path)} />}
      <BlogDetailPage blog={blog} html={html} toc={toc} minutes={readingMinutes} />
    </>
  );
}
