import type Stripe from "stripe";
import User from "@/server/models/Auth.model";
import { getStripe, STRIPE_API_VERSION } from "./stripeClient";

// A person's Stripe customer: it holds their saved cards, and the app's
// payment sheet uses it (with a short-lived ephemeral key) to offer them.
// Stripe keeps the card details; WHA keeps only the customer id.

export async function customerIdOf(userId: string): Promise<string | null> {
  const u: any = await User.findById(userId).select("+stripe_customer_id").lean();
  return u?.stripe_customer_id ?? null;
}

/** The person's customer id, creating the customer the first time. */
export async function ensureCustomer(user: { id: string; email?: string | null; name?: string | null }): Promise<string> {
  const existing = await customerIdOf(user.id);
  if (existing) return existing;
  const stripe = getStripe();
  const customer = await stripe.customers.create(
    { email: user.email || undefined, name: user.name || undefined, metadata: { user_id: user.id } },
    { idempotencyKey: `wha-customer-${user.id}` },
  );
  // Another request may have stored one meanwhile: keep the first.
  const res = await User.updateOne({ _id: user.id, stripe_customer_id: null }, { $set: { stripe_customer_id: customer.id } });
  if (!res.modifiedCount) return (await customerIdOf(user.id)) ?? customer.id;
  return customer.id;
}

/** What the app's payment sheet needs to show and save cards. */
export async function sheetKeys(customerId: string) {
  const key = await getStripe().ephemeralKeys.create({ customer: customerId }, { apiVersion: STRIPE_API_VERSION });
  return { customer_id: customerId, ephemeral_key: key.secret, publishable_key: process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY ?? null };
}

export type CardView = { id: string; brand: string; last4: string; exp_month: number; exp_year: number; default: boolean; wallet: string | null };

export async function listCards(customerId: string): Promise<CardView[]> {
  const stripe = getStripe();
  const [customer, pms] = await Promise.all([
    stripe.customers.retrieve(customerId),
    stripe.paymentMethods.list({ customer: customerId, type: "card", limit: 20 }),
  ]);
  const def = !("deleted" in customer && customer.deleted)
    ? ((customer as Stripe.Customer).invoice_settings?.default_payment_method as string | null)
    : null;
  return pms.data.map((pm) => ({
    id: pm.id,
    brand: pm.card?.brand ?? "card",
    last4: pm.card?.last4 ?? "",
    exp_month: pm.card?.exp_month ?? 0,
    exp_year: pm.card?.exp_year ?? 0,
    default: pm.id === def || (!def && pm.id === pms.data[0]?.id),
    wallet: pm.card?.wallet?.type ?? null,
  }));
}

/** The card if it belongs to this customer, else null. */
export async function ownCard(customerId: string, pmId: string): Promise<Stripe.PaymentMethod | null> {
  if (!/^pm_[A-Za-z0-9_]+$/.test(pmId)) return null;
  try {
    const pm = await getStripe().paymentMethods.retrieve(pmId);
    return pm.customer === customerId ? pm : null;
  } catch {
    return null;
  }
}
