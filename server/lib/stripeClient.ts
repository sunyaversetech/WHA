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

/** Webhook signing secrets: the account endpoint's and the Connect endpoint's. */
export function webhookSecrets(): string[] {
  return [process.env.STRIPE_WEBHOOK_SECRET, process.env.STRIPE_CONNECT_WEBHOOK_SECRET].filter(
    (s): s is string => !!s,
  );
}
