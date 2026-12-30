import { loadSite } from "@/server/lib/siteData";

// robots.txt for a business website (proxy.ts sends /robots.txt on a site host here).
export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const data = await loadSite(decodeURIComponent(slug), false, null);
  const body =
    data && data.url
      ? `User-agent: *\nAllow: /\n\nSitemap: ${data.url}/sitemap.xml\n`
      : "User-agent: *\nDisallow: /\n";
  return new Response(body, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=3600" } });
}
