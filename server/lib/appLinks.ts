import { SITE_URL } from "@/lib/seo";

// Addresses that lead people from email or a Stripe page back into the app.
// Email clients and Stripe need https links, so links point at a WHA API
// address that redirects to the app's own scheme.

/**
 * This deployment's public origin (no trailing slash). In production it is never
 * empty: without NEXT_PUBLIC_APP_URL, links would have no site in front of them.
 */
export function apiOrigin(): string {
  const configured = (process.env.NEXT_PUBLIC_APP_URL ?? "").trim();
  return (configured || (process.env.NODE_ENV === "production" ? SITE_URL : "")).replace(/\/+$/, "");
}

/** The mobile app's URL scheme: MOBILE_APP_SCHEME, else "whamobile". */
export function appScheme(): string {
  const configured = process.env.MOBILE_APP_SCHEME ?? "";
  return /^[a-z][a-z0-9+.-]*$/i.test(configured) ? configured : "whamobile";
}

/**
 * Where app links start. Normally `<scheme>://`. Expo Go and Expo web can't open
 * the app's own scheme, so in development MOBILE_APP_LINK_BASE can point links at
 * them instead: exp://192.168.1.65:8081 (Expo Go, the address Expo prints) or
 * http://localhost:8081 (the app in a browser). Ignored in production.
 */
export function appLinkBase(): string {
  const dev = process.env.NODE_ENV === "production" ? "" : (process.env.MOBILE_APP_LINK_BASE ?? "").trim();
  if (/^exps?:\/\/[^\s/]+(\/[^\s]*)?$/i.test(dev)) {
    const base = dev.replace(/\/+$/, "");
    return /\/--$/.test(base) ? `${base}/` : `${base}/--/`;
  }
  if (/^https?:\/\/[^\s/]+\/?$/i.test(dev)) return `${dev.replace(/\/+$/, "")}/`;
  return `${appScheme()}://`;
}

/**
 * The address people reach this API at. Outside production, the address this
 * request came in on: a phone on the local network can't reach "localhost".
 */
export function requestOrigin(req: Request): string {
  if (process.env.NODE_ENV !== "production") {
    const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
    if (host && /^[a-z0-9.-]+(:\d+)?$/i.test(host)) {
      const proto = req.headers.get("x-forwarded-proto") === "https" || new URL(req.url).protocol === "https:" ? "https" : "http";
      return `${proto}://${host}`;
    }
  }
  return apiOrigin();
}

function isLocalHost(h: string): boolean {
  return (
    h === "localhost" ||
    h === "127.0.0.1" ||
    /^10\.\d+\.\d+\.\d+$/.test(h) ||
    /^192\.168\.\d+\.\d+$/.test(h) ||
    /^172\.(1[6-9]|2\d|3[01])\.\d+\.\d+$/.test(h)
  );
}

/** Whether other companies' servers can reach this address: not this machine or the local network. */
export function isPublicOrigin(origin: string): boolean {
  try {
    const h = new URL(origin).hostname;
    return h.includes(".") && !h.endsWith(".local") && !isLocalHost(h);
  } catch {
    return false;
  }
}

/**
 * A return address the app asked for (e.g. after Stripe), when the app can own
 * it: its own scheme; outside production also Expo Go (exp://) and the app in a
 * browser on this machine or the local network. Null for anything else, so it
 * can't send people to another site.
 */
export function appReturnTarget(candidate: unknown): string | null {
  if (typeof candidate !== "string" || !candidate || candidate.length > 300) return null;
  let u: URL;
  try {
    u = new URL(candidate);
  } catch {
    return null;
  }
  if (u.search || u.hash || u.username || u.password) return null;
  if (u.protocol === `${appScheme().toLowerCase()}:`) return candidate;
  if (process.env.NODE_ENV === "production") return null;
  if (u.protocol === "exp:" || u.protocol === "exps:") return candidate;
  if ((u.protocol === "http:" || u.protocol === "https:") && isLocalHost(u.hostname)) return candidate;
  return null;
}

/** A redirect to a return address checked by appReturnTarget, with these query values. */
export function redirectTo(target: string, params: Record<string, string>): Response {
  return new Response(null, {
    status: 302,
    headers: { Location: `${target}?${new URLSearchParams(params)}`, "Cache-Control": "no-store" },
  });
}

/** A redirect into the app, e.g. appRedirect("invite", {id}) → whamobile://invite?id=... */
export function appRedirect(path: string, params: Record<string, string>): Response {
  const target = `${appLinkBase()}${path}?${new URLSearchParams(params)}`;
  return new Response(null, { status: 302, headers: { Location: target, "Cache-Control": "no-store" } });
}
