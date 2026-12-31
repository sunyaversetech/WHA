import { SignJWT, jwtVerify } from "jose";

// The website booking widget (/embed/:slug, loaded by public/embed.js on a
// business's own site). Two things live here:
//  - the list of websites a business lets show its widget, and the
//    Content-Security-Policy that enforces it;
//  - the widget's guest token. It is NOT a sign-in: it only works on the
//    booking routes that read it (bookingCaller and /api/embed/*), for one
//    business, for a short time. It is signed with its own key, so it is
//    never accepted as an app access token or a website session.
//
// Only `jose` is imported, so proxy.ts could use this file too.

export const MAX_EMBED_DOMAINS = 5;
export const EMBED_TOKEN_MINUTES = 45;
export const EMBED_HEADER = "x-wha-embed";

const HOST = /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

/**
 * A website as typed by a business ("https://www.Example.com/book") to the
 * host we store ("example.com"). "localhost" is allowed, for testing a site
 * before it goes live. Null when it isn't a website address.
 */
export function normalizeDomain(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  let s = raw.trim().toLowerCase();
  if (!s) return null;
  s = s.replace(/^[a-z][a-z0-9+.-]*:\/\//, "");
  s = s.split(/[/?#]/)[0];
  s = s.replace(/:\d+$/, "");
  s = s.replace(/^www\./, "");
  s = s.replace(/\.$/, "");
  if (s === "localhost") return s;
  return HOST.test(s) ? s : null;
}

/** The host of a page's origin or address, normalised the same way. */
export function domainOfOrigin(origin: unknown): string | null {
  if (typeof origin !== "string" || !origin) return null;
  try {
    const u = new URL(origin);
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    return normalizeDomain(u.hostname);
  } catch {
    return null;
  }
}

export function cleanDomains(list: unknown): string[] {
  if (!Array.isArray(list)) return [];
  const out: string[] = [];
  for (const item of list) {
    const d = normalizeDomain(item);
    if (d && !out.includes(d)) out.push(d);
  }
  return out;
}

export const domainAllowed = (allowed: string[] | null | undefined, domain: string | null) =>
  !!domain && cleanDomains(allowed ?? []).includes(domain);

/**
 * frame-ancestors for a business's widget: WHA itself (the dashboard preview)
 * and each allowed website, with and without "www".
 */
export function frameAncestors(allowed: string[] | null | undefined): string {
  const sources = ["'self'"];
  for (const d of cleanDomains(allowed ?? [])) {
    if (d === "localhost") {
      sources.push("http://localhost:*", "http://127.0.0.1:*");
    } else {
      sources.push(`https://${d}`, `https://www.${d}`);
    }
  }
  return `frame-ancestors ${sources.join(" ")}`;
}

// ---------------------------------------------------------------- token

export type EmbedClaims = {
  /** The customer (User._id) the booking is made for. */
  sub: string;
  /** The only business this token can book. */
  business_id: string;
  /** The website showing the widget, when it is on the business's list. */
  domain: string | null;
};

const AUDIENCE = "wha-embed";

function key(): Uint8Array {
  // The widget's own secret if set; otherwise one of the secrets the server
  // already has. NextAuth reads NEXTAUTH_SECRET itself, so a deployment can
  // have that one without NEXT_AUTH_SECRET. The key is derived with a prefix,
  // so a widget token is never valid as a login or app token.
  const secret =
    process.env.EMBED_TOKEN_SECRET ||
    process.env.NEXT_AUTH_SECRET ||
    process.env.NEXTAUTH_SECRET ||
    process.env.AUTH_SECRET ||
    process.env.MOBILE_JWT_SECRET;
  if (!secret) throw new Error("Server misconfigured: no secret for the booking widget");
  return new TextEncoder().encode(`wha-embed-v1:${secret}`);
}

export async function signEmbedToken(claims: EmbedClaims): Promise<{ token: string; expires_in: number }> {
  const token = await new SignJWT({ biz: claims.business_id, dom: claims.domain })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(claims.sub)
    .setAudience(AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(`${EMBED_TOKEN_MINUTES}m`)
    .sign(key());
  return { token, expires_in: EMBED_TOKEN_MINUTES * 60 };
}

export async function verifyEmbedToken(raw: string | null | undefined): Promise<EmbedClaims | null> {
  if (!raw) return null;
  try {
    const { payload } = await jwtVerify(raw, key(), { algorithms: ["HS256"], audience: AUDIENCE });
    if (!payload.sub || typeof payload.biz !== "string") return null;
    return { sub: payload.sub, business_id: payload.biz, domain: typeof payload.dom === "string" ? payload.dom : null };
  } catch {
    return null;
  }
}
