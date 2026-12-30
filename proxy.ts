import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
// Edge-safe: verifyAccessToken imports ONLY `jose`, nothing Mongoose-dependent — see
// the comment at the top of that file. Never import mobileTokens.ts here instead.
import { verifyAccessToken } from "@/server/lib/mobileJwt";
// Host rules for business websites; no database imports (see that file).
import { classifyHost, freeSiteUrl, hostOf, siteHostCacheKey } from "@/server/lib/siteHost";

const redisClient = new Redis({
  url: process.env.UPSTASH_REDIS_REST_URL!,
  token: process.env.UPSTASH_REDIS_REST_TOKEN!,
});

const ratelimiter = new Ratelimit({
  redis: redisClient,
  limiter: Ratelimit.slidingWindow(20, "10 s"),
  analytics: true,
  prefix: "@booking-proxy-limiter",
});

// CORS for the app when it runs in a browser (Expo web, dev builds on the LAN).
// CORS_ALLOWED_ORIGINS: comma-separated origins, or unset / "*" for any origin
// (for now). Cookies are never allowed cross-origin (no Allow-Credentials), so
// only bearer-token calls work from other origins; the website is unaffected.
function allowedOrigin(origin: string | null): string | null {
  if (!origin) return null;
  const raw = (process.env.CORS_ALLOWED_ORIGINS ?? "*").trim();
  if (raw === "" || raw === "*") return origin;
  return raw.split(",").map((o) => o.trim()).includes(origin) ? origin : null;
}

function withCors(res: NextResponse, origin: string | null): NextResponse {
  const allow = allowedOrigin(origin);
  if (!allow) return res;
  res.headers.set("Access-Control-Allow-Origin", allow);
  res.headers.set("Vary", "Origin");
  res.headers.set("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
  res.headers.set(
    "Access-Control-Allow-Headers",
    "Authorization, Content-Type, Accept, X-Business-Id, Idempotency-Key",
  );
  res.headers.set("Access-Control-Max-Age", "86400");
  return res;
}

function getClientIp(request: NextRequest): string {
  return (
    request.headers.get("x-forwarded-for")?.split(",")[0] ||
    request.headers.get("x-real-ip") ||
    "127.0.0.1"
  );
}

// ---- The booking widget (/embed/:slug) ----
// Other websites show it in a frame. Each business lists the websites allowed
// to (dashboard → Website widget); the browser enforces that list through
// frame-ancestors. The list is read from /api/embed/frame-policy and kept in
// Redis for a few minutes. If it can't be read, any website may frame the
// page, and the widget's own check (components/Embed) still refuses to take
// a booking for a website that isn't on the list.
const FRAME_POLICY_SECONDS = 300;

function frameAncestorsFor(domains: string[]): string {
  const sources = ["'self'"];
  for (const d of domains) {
    if (d === "localhost") sources.push("http://localhost:*", "http://127.0.0.1:*");
    else if (/^[a-z0-9.-]+$/.test(d)) sources.push(`https://${d}`, `https://www.${d}`);
  }
  return `frame-ancestors ${sources.join(" ")}`;
}

async function embedFramePolicy(request: NextRequest, slug: string): Promise<string> {
  const hasRedis = !!process.env.UPSTASH_REDIS_REST_URL && !!process.env.UPSTASH_REDIS_REST_TOKEN;
  const cacheKey = `embed:frame:${slug.toLowerCase()}`;
  try {
    if (hasRedis) {
      const kept = await redisClient.get<string[]>(cacheKey);
      if (Array.isArray(kept)) return frameAncestorsFor(kept);
    }
    const url = new URL("/api/embed/frame-policy", request.url);
    url.searchParams.set("slug", slug);
    const res = await fetch(url, { headers: { accept: "application/json" }, cache: "no-store" });
    if (!res.ok) return "frame-ancestors *";
    const json = (await res.json()) as { domains?: unknown };
    const domains = Array.isArray(json.domains) ? json.domains.filter((d): d is string => typeof d === "string") : [];
    if (hasRedis) await redisClient.set(cacheKey, domains, { ex: FRAME_POLICY_SECONDS }).catch(() => null);
    return frameAncestorsFor(domains);
  } catch {
    return "frame-ancestors *";
  }
}

// ---- Business websites ----
// <slug>.whaustralia.com and businesses' own domains are rewritten to
// /site/:slug. A custom domain's slug comes from /api/site/resolve and is kept
// in Redis for a few minutes (a domain with no live site for a minute).
const SITE_HOST_SECONDS = 300;
const SITE_HOST_MISS_SECONDS = 60;
const MISSING_SITE = "__none";

async function slugForCustomHost(request: NextRequest, host: string): Promise<string | null> {
  const hasRedis = !!process.env.UPSTASH_REDIS_REST_URL && !!process.env.UPSTASH_REDIS_REST_TOKEN;
  const key = siteHostCacheKey(host);
  try {
    if (hasRedis) {
      const kept = await redisClient.get<string>(key);
      if (typeof kept === "string") return kept === MISSING_SITE ? null : kept;
    }
    const url = new URL("/api/site/resolve", request.url);
    url.searchParams.set("host", host);
    const res = await fetch(url, { headers: { accept: "application/json" }, cache: "no-store" });
    const json = res.ok ? ((await res.json()) as { slug?: unknown }) : null;
    const slug = typeof json?.slug === "string" ? json.slug : null;
    if (hasRedis && res.ok) {
      await redisClient.set(key, slug ?? MISSING_SITE, { ex: slug ? SITE_HOST_SECONDS : SITE_HOST_MISS_SECONDS }).catch(() => null);
    }
    return slug;
  } catch {
    return null;
  }
}

/** Paths a business website's host serves as-is: the app's API, its assets and the widget. */
function siteHostPassThrough(pathname: string): boolean {
  if (pathname.startsWith("/api/") || pathname.startsWith("/_next/") || pathname.startsWith("/embed")) return true;
  if (pathname === "/robots.txt" || pathname === "/sitemap.xml") return false;
  return /\.[a-z0-9]{2,5}$/i.test(pathname);
}

/** null to carry on as WHA; otherwise the response for a business website's host. */
async function businessSite(request: NextRequest): Promise<NextResponse | null> {
  const host = hostOf(request.headers.get("x-forwarded-host") ?? request.headers.get("host"));
  const site = classifyHost(host);
  const { pathname } = request.nextUrl;

  if (site.kind === "main") {
    // /site/:slug on WHA itself is only for the dashboard's previews; anyone
    // else is sent to the business's own address so there's one copy to index.
    if (pathname.startsWith("/site/") && request.nextUrl.searchParams.get("preview") !== "1") {
      const slug = decodeURIComponent(pathname.split("/")[2] ?? "");
      const dest =
        host === "localhost"
          ? `${request.nextUrl.protocol}//${slug}.localhost${request.nextUrl.port ? `:${request.nextUrl.port}` : ""}/`
          : freeSiteUrl(slug);
      return dest ? NextResponse.redirect(dest, 308) : new NextResponse("Not found", { status: 404 });
    }
    return null;
  }

  if (siteHostPassThrough(pathname)) return null;
  const slug = site.kind === "sub" ? site.slug : await slugForCustomHost(request, site.host);
  const url = request.nextUrl.clone();
  url.pathname = `/site/${encodeURIComponent(slug ?? MISSING_SITE)}${pathname === "/" ? "" : pathname}`;
  const res = NextResponse.rewrite(url);
  res.headers.set("X-Robots-Tag", slug ? "all" : "noindex");
  return res;
}

export async function proxy(request: NextRequest) {
  const origin = request.headers.get("origin");
  const site = await businessSite(request);
  if (site) return site;
  if (request.nextUrl.pathname.startsWith("/embed/")) {
    let slug = request.nextUrl.pathname.split("/")[2] ?? "";
    try {
      slug = decodeURIComponent(slug);
    } catch {
      slug = "";
    }
    const res = NextResponse.next();
    res.headers.set("Content-Security-Policy", slug ? await embedFramePolicy(request, slug) : "frame-ancestors 'self'");
    res.headers.set("X-Robots-Tag", "noindex");
    return res;
  }
  // Browser preflight: answer it here, before rate limiting or the route.
  if (request.method === "OPTIONS" && request.nextUrl.pathname.startsWith("/api")) {
    return withCors(new NextResponse(null, { status: 204 }), origin);
  }
  if (request.nextUrl.pathname.startsWith("/api")) {
    if (
      !process.env.UPSTASH_REDIS_REST_URL ||
      !process.env.UPSTASH_REDIS_REST_TOKEN
    ) {
      console.warn(
        "Upstash Redis environment variables are missing! Rate limiting skipped.",
      );
      return withCors(NextResponse.next(), origin);
    }

    // Key by authenticated user id when the request carries a valid mobile bearer
    // token, so many devices sharing one carrier/NAT IP don't collide against a
    // single shared budget — otherwise fall back to IP exactly as before. The limit
    // itself (20 req/10s) is unchanged either way; only the key differs. A malformed,
    // expired, or absent token just falls through to the IP-keyed path — this never
    // rejects a request on token grounds, that's each route's own job.
    let rateLimitKey: string;
    const authHeader = request.headers.get("authorization");
    if (authHeader?.startsWith("Bearer ")) {
      try {
        const claims = await verifyAccessToken(
          authHeader.slice("Bearer ".length).trim(),
        );
        rateLimitKey = claims
          ? `user:${claims.sub}`
          : `ip:${getClientIp(request)}`;
      } catch {
        // MobileAuthConfigError (MOBILE_JWT_SECRET missing) or any other failure —
        // don't let a rate-limiter concern block the request or crash the proxy.
        rateLimitKey = `ip:${getClientIp(request)}`;
      }
    } else {
      rateLimitKey = `ip:${getClientIp(request)}`;
    }

    const { success } = await ratelimiter.limit(rateLimitKey);

    if (!success) {
      return withCors(new NextResponse(
        JSON.stringify({
          success: false,
          error: "Too many requests. Please slow down.",
        }),
        { status: 429, headers: { "Content-Type": "application/json" } },
      ), origin);
    }
    return withCors(NextResponse.next(), origin);
  }

  // Every other WHA page: untouched (the proxy only runs on them to spot business-website hosts).
  return NextResponse.next();
}

export const config = {
  // Every path, for business-website hosts; static build assets skip the proxy.
  matcher: ["/((?!_next/static|_next/image).*)"],
};
