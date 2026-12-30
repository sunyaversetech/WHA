import { plain } from "@/components/Site/rich";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { loadSite } from "@/server/lib/siteData";
import SiteRenderer from "@/components/Site/SiteRenderer";
import PreviewHost from "@/components/Site/PreviewHost";
import { fill } from "@/lib/site/doc";
import { categoryWord, usableImages } from "@/components/Site/format";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

async function read({ params, searchParams }: Props) {
  const { slug } = await params;
  const q = await searchParams;
  // ?preview=1: the dashboard's editor and template previews. Shows the draft
  // (or a template) even when nothing is published, never indexed.
  const preview = one(q.preview) === "1";
  const template = preview ? one(q.template) ?? null : null;
  const data = await loadSite(decodeURIComponent(slug), preview, template);
  return { data, preview };
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const { data, preview } = await read(props);
  if (!data) return { title: "Not found", robots: { index: false, follow: false } };
  const { business, doc } = data;
  const hero = doc.sections.find((s) => s.type === "hero" && !s.hidden);
  const ctx = { name: business.name, city: business.city, category: categoryWord(business.category) };
  const sub = hero && typeof hero.props.subheadline === "string" ? plain(fill(hero.props.subheadline, ctx)) : "";
  const description = (sub || business.about || `${business.name} in ${business.city}. Book online.`).slice(0, 160);
  const image = usableImages(business.photos)[0];
  const title = business.city ? `${business.name} | ${business.city}` : business.name;
  return {
    // The site's own name, not WHA's title template.
    title: { absolute: title },
    description,
    ...(data.url ? { metadataBase: new URL(data.url), alternates: { canonical: "/" } } : {}),
    robots: preview || !data.published ? { index: false, follow: false } : { index: true, follow: true },
    icons: business.logo ? { icon: business.logo, apple: business.logo } : undefined,
    openGraph: {
      type: "website",
      title,
      description,
      ...(data.url ? { url: data.url } : {}),
      siteName: business.name,
      ...(image ? { images: [{ url: image }] } : {}),
    },
    twitter: { card: image ? "summary_large_image" : "summary", title, description },
  };
}

export default async function SitePage(props: Props) {
  const { data, preview } = await read(props);
  if (!data) notFound();
  return preview ? <PreviewHost data={data} /> : <SiteRenderer data={data} />;
}
