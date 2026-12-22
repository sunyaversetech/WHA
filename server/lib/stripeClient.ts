import Stripe from "stripe";

// One Stripe client for server code that calls the Stripe API for businesses
// (owner ID checks and payout accounts). Older routes keep their own clients.
//
// Outside production, STRIPE_API_HOST (with STRIPE_API_PORT and
// STRIPE_API_PROTOCOL) can point the client at a local stand-in for tests.

export const STRIPE_API_VERSION = "2024-06-20" as const;

let client: Stripe | null = null;

export function stripeConfigured(): boolean {
  return !!process.env.STRIPE_SECRET_KEY;
}

export function getStripe(): Stripe {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new Error("Stripe is not configured");
  if (!client) {
    const host = process.env.NODE_ENV !== "production" ? process.env.STRIPE_API_HOST : undefined;
    client = new Stripe(key, {
      apiVersion: STRIPE_API_VERSION,
      maxNetworkRetries: 1,
      ...(host
        ? {
            host,
            port: process.env.STRIPE_API_PORT || undefined,
            protocol: process.env.STRIPE_API_PROTOCOL === "http" ? "http" : "https",
          }
        : {}),
    });
  }
  return client;
}

/** Stripe's v2 API (Accounts v2), which the stripe-node version in use predates. */
export const STRIPE_V2_API_VERSION = "2026-12-16.endive";

/** A Stripe v2 error, shaped like the SDK's so callers can report it the same way. */
export class StripeV2Error extends Stripe.errors.StripeError {}

/** Call Stripe's v2 API: JSON in and out. Honours the same test stand-in as getStripe(). */
export async function stripeV2<T = any>(method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new Error("Stripe is not configured");
  const host = process.env.NODE_ENV !== "production" ? process.env.STRIPE_API_HOST : undefined;
  const origin = host
    ? `${process.env.STRIPE_API_PROTOCOL === "http" ? "http" : "https"}://${host}${process.env.STRIPE_API_PORT ? `:${process.env.STRIPE_API_PORT}` : ""}`
    : "https://api.stripe.com";
  const res = await fetch(`${origin}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${key}`,
      "Stripe-Version": STRIPE_V2_API_VERSION,
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json: any = await res.json().catch(() => ({}));
  if (!res.ok) {
    const e = json?.error ?? {};
    throw new StripeV2Error({
      type: e.type || "invalid_request_error",
      code: e.code,
      message: e.message || `Stripe returned ${res.status}`,
      statusCode: res.status,
    } as any);
  }
  return json as T;
}

/**
 * Webhook signing secrets, any of which may sign an event: the account endpoint's,
 * the Connect endpoint's, and the Stripe CLI's (`stripe listen`, for local testing).
 */
export function webhookSecrets(): string[] {
  return [
    process.env.STRIPE_WEBHOOK_SECRET,
    process.env.STRIPE_CONNECT_WEBHOOK_SECRET,
    process.env.SIGNING_STRIPE_WEBHOOK_SECRET,
  ]
    .map((s) => (s ?? "").trim())
    .filter((s) => s.startsWith("whsec_"));
}
