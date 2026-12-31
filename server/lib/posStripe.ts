import Stripe from "stripe";
import { getStripe } from "./stripeClient";

// Stripe calls for the register's card readers. Payments are direct charges:
// everything lives on the business's own Stripe account, the money goes
// straight there, and WHA's fee is the application fee. None of it passes
// through WHA's weekly payouts.

export const onAccount = (stripeAccount: string, idempotencyKey?: string): Stripe.RequestOptions => ({ stripeAccount, ...(idempotencyKey ? { idempotencyKey } : {}) });

/** Practice mode: Stripe's test key is in use, so no real card is ever charged. */
export const stripeTestMode = () => (process.env.STRIPE_SECRET_KEY ?? "").startsWith("sk_test_");

/** Stripe gave no clear answer: the call may or may not have worked. */
export function isUnclear(err: unknown): boolean {
  if (!(err instanceof Stripe.errors.StripeError)) return false;
  return (
    err instanceof Stripe.errors.StripeConnectionError ||
    err instanceof Stripe.errors.StripeAPIError ||
    err instanceof Stripe.errors.StripeRateLimitError ||
    err instanceof Stripe.errors.StripeIdempotencyError ||
    err.code === "terminal_reader_timeout" ||
    err.code === "lock_timeout" ||
    // The same request is still being handled for someone else.
    err.code === "idempotency_key_in_use" ||
    (err.statusCode ?? 0) >= 500
  );
}

/** A Stripe refusal in words for the person at the register. */
export function stripeSays(err: unknown): string {
  if (!(err instanceof Stripe.errors.StripeError)) throw err;
  switch (err.code) {
    case "terminal_reader_offline":
      return "The card reader is offline. Check it’s on and connected to the internet.";
    case "terminal_reader_busy":
      return "The card reader is busy. Wait a moment and try again.";
    case "resource_missing":
      return "Stripe can’t find this card reader any more. Remove it and add it again.";
    default:
      return isUnclear(err) ? "We couldn’t reach Stripe. Try again in a moment." : `Stripe couldn’t do this: ${err.message}`;
  }
}

export type StripeRefund = { state: "done"; id: string } | { state: "refused"; message: string } | { state: "unclear" };

/**
 * Send one refund to the customer's card. Safe to repeat: Stripe is asked for
 * a refund already made with this key first, as its own idempotency keys
 * expire after a day.
 */
export async function refundOnCard(account: string, paymentIntent: string, amount: number, key: string): Promise<StripeRefund> {
  const stripe = getStripe();
  try {
    const before = await stripe.refunds.list({ payment_intent: paymentIntent, limit: 100 }, onAccount(account));
    const refund =
      before.data.find((r) => r.metadata?.pos_refund_key === key) ??
      (await stripe.refunds.create({ payment_intent: paymentIntent, amount, metadata: { pos_refund_key: key } }, onAccount(account, `pos-refund-${key}`)));
    if (refund.status === "failed" || refund.status === "canceled") return { state: "refused", message: "Stripe couldn’t refund this card. Refund it another way." };
    return { state: "done", id: refund.id };
  } catch (err) {
    if (isUnclear(err)) return { state: "unclear" };
    return { state: "refused", message: stripeSays(err) };
  }
}
