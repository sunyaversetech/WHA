// Business websites: which website a request's host belongs to. No database
// and no Node-only imports, so proxy.ts can use it.
//
//   whaustralia.com, www.whaustralia.com, *.vercel.app, localhost  → WHA itself
//   <slug>.whaustralia.com (and <slug>.localhost in development)  → that business's free address
//   anything else                                                  → a business's own domain

export const SITE_ROOT_DOMAIN = (process.env.SITE_ROOT_DOMAIN || "whaustralia.com").toLowerCase();

/** Subdomains that are never a business website. */
const RESERVED = new Set([
  "www", "app", "api", "admin", "dashboard", "mail", "email", "smtp", "help", "support", "blog",
  "static", "cdn", "assets", "media", "img", "embed", "status", "docs", "dev", "staging", "test",
  "m", "shop", "business", "businesses", "auth", "login", "account",
]);

const LABEL = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/;

/** "Example.com:3000" → "example.com". */
export function hostOf(raw: string | null | undefined): string {
  return (raw ?? "").trim().toLowerCase().split(",")[0].trim().replace(/:\d+$/, "").replace(/\.$/, "");
}

/** The subdomain a business slug gets, or null when the slug can't be one. */
export function subdomainFor(slug: string | null | undefined): string | null {
  const s = (slug ?? "").toLowerCase();
  return LABEL.test(s) && !RESERVED.has(s) ? s : null;
}

export type SiteHost = { kind: "main" } | { kind: "sub"; slug: string } | { kind: "custom"; host: string };

export function classifyHost(host: string): SiteHost {
  if (!host || host === SITE_ROOT_DOMAIN || host === `www.${SITE_ROOT_DOMAIN}`) return { kind: "main" };
  if (host === "localhost" || /^\d+\.\d+\.\d+\.\d+$/.test(host) || host.endsWith(".vercel.app")) return { kind: "main" };
  for (const root of [SITE_ROOT_DOMAIN, "localhost"]) {
    if (host.endsWith(`.${root}`)) {
      const label = host.slice(0, -(root.length + 1));
      const slug = label.includes(".") ? null : subdomainFor(label);
      return slug ? { kind: "sub", slug } : { kind: "main" };
    }
  }
  return { kind: "custom", host };
}

/** The free address of a business's website. */
export const freeSiteUrl = (slug: string) => {
  const sub = subdomainFor(slug);
  return sub ? `https://${sub}.${SITE_ROOT_DOMAIN}` : null;
};

/** The address search engines should use: the business's own domain once it's connected. */
export function siteUrlFor(slug: string, domain?: { name?: string | null; status?: string | null } | null): string | null {
  if (domain?.name && domain.status === "active") return `https://${domain.name}`;
  return freeSiteUrl(slug);
}

/**
 * A domain a business may connect: lowercase host only, no scheme, path or
 * port, "www." removed (it is connected alongside). Null when it isn't one,
 * or when it belongs to WHA or the hosting platform.
 */
export function cleanCustomDomain(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  let s = raw.trim().toLowerCase();
  s = s.replace(/^[a-z][a-z0-9+.-]*:\/\//, "").split(/[/?#]/)[0].replace(/:\d+$/, "").replace(/\.$/, "").replace(/^www\./, "");
  if (s.length > 253 || !s.includes(".")) return null;
  if (!s.split(".").every((l) => LABEL.test(l))) return null;
  if (/^\d+(\.\d+){3}$/.test(s)) return null;
  if (s === SITE_ROOT_DOMAIN || s.endsWith(`.${SITE_ROOT_DOMAIN}`) || s.endsWith(".vercel.app") || s.endsWith(".localhost")) return null;
  return s;
}

/** Redis key for a custom domain's slug (proxy.ts keeps the answer for a few minutes). */
export const siteHostCacheKey = (host: string) => `site:host:${host.toLowerCase()}`;
