// Addresses that lead people from email or a Stripe page back into the app.
// Email clients and Stripe need https links, so links point at a WHA API
// address that redirects to the app's own scheme.

/** This deployment's public origin (no trailing slash). */
export function apiOrigin(): string {
  return (process.env.NEXT_PUBLIC_APP_URL || "").replace(/\/+$/, "");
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

/** A redirect into the app, e.g. appRedirect("invite", {id}) → whamobile://invite?id=... */
export function appRedirect(path: string, params: Record<string, string>): Response {
  const target = `${appLinkBase()}${path}?${new URLSearchParams(params)}`;
  return new Response(null, { status: 302, headers: { Location: target, "Cache-Control": "no-store" } });
}
