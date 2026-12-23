import Stripe from "stripe";
import Business from "@/server/models/Business.model";
import IdentityVerification from "@/server/models/IdentityVerification.model";
import { getStripe, stripeV2 } from "./stripeClient";
import { writeBusiness } from "./businessAccess";
import { sendPushToUser } from "./push";
import { mobileError } from "./mobileResponse";
import { apiOrigin } from "./appLinks";
import logger from "@/lib/logger";

// Stripe for businesses: the owner's ID check (Stripe Identity) and the payout
// account (Stripe Connect Express). WHA keeps only ids and outcomes: Stripe
// holds the ID images and the bank details.
//
// Webhooks only say that something changed: the current state is always read
// back from Stripe, so events arriving out of order cannot leave a stale state.

// ---------------------------------------------------------------------------
// Shared
// ---------------------------------------------------------------------------

export type StripeFlow = "identity" | "payouts";

/**
 * Where Stripe sends the person back: a WHA address that hands over to the app.
 * `origin` is where the app reaches the API (see requestOrigin); `to` is the
 * app's own return address, already checked with appReturnTarget.
 */
export function stripeReturnUrl(
  flow: StripeFlow,
  businessId: string,
  result: "done" | "refresh",
  opts: { origin?: string; to?: string | null } = {},
): string {
  const query = new URLSearchParams({ flow, business: businessId, result, ...(opts.to ? { to: opts.to } : {}) });
  return `${opts.origin ?? apiOrigin()}/api/mobile/v1/stripe/return?${query}`;
}

/** A mobile error for a failed Stripe call (502), or a 500 for anything else. */
export function stripeFailure(err: unknown, context: Record<string, unknown> = {}) {
  if (err instanceof Stripe.errors.StripeError) {
    logger.warn({ err: { type: err.type, code: err.code, message: err.message }, ...context }, "Stripe call failed");
    return mobileError(`Stripe could not complete this: ${err.message}`, 502, null, "STRIPE_ERROR");
  }
  logger.error({ err, ...context }, "Business Stripe route failed");
  return mobileError((err as any)?.message || "Internal Server Error", 500);
}

// ---------------------------------------------------------------------------
// Owner ID (Stripe Identity)
// ---------------------------------------------------------------------------

export function identityView(v: any) {
  if (!v) return null;
  return {
    id: String(v._id),
    status: v.status as string,
    document_type: v.document_type ?? null,
    last_error_code: v.last_error_code ?? null,
    verified_at: v.verified_at ?? null,
    created_at: v.createdAt ?? null,
  };
}

/** Copy a VerificationSession's state onto WHA's record of it. Null when WHA has no record. */
export async function applyIdentitySession(session: Stripe.Identity.VerificationSession): Promise<any | null> {
  const before = await IdentityVerification.findOne({ provider_session_id: session.id }).lean<any>();
  if (!before) return null;
  const set: Record<string, unknown> = {
    status: session.status,
    last_error_code: session.last_error?.code ?? null,
  };
  if (session.status === "verified" && !before.verified_at) set.verified_at = new Date();
  const after = await IdentityVerification.findByIdAndUpdate(before._id, { $set: set }, { new: true }).lean<any>();

  // Stripe looked at the ID and could not verify it: the owner has to try again.
  if (before.status === "processing" && session.status === "requires_input") {
    await sendPushToUser(String(before.user_id), {
      title: "Your ID check needs another try",
      body: "We couldn't verify your ID. Open your business setup to try again.",
      data: { type: "business_identity", related_id: String(before.business_id), status: session.status },
    }).catch((err) => logger.error({ err }, "Failed to push ID check result"));
  }
  return after;
}

/** An open check (not yet verified or cancelled), brought up to date from Stripe. Never throws. */
export async function refreshIdentity(record: any | null): Promise<any | null> {
  if (!record?.provider_session_id || !["requires_input", "processing"].includes(record.status)) return record;
  if (!process.env.STRIPE_SECRET_KEY) return record;
  try {
    const session = await getStripe().identity.verificationSessions.retrieve(record.provider_session_id);
    return (await applyIdentitySession(session)) ?? record;
  } catch (err) {
    logger.warn({ err, id: String(record._id) }, "Could not refresh ID check from Stripe");
    return record;
  }
}

// ---------------------------------------------------------------------------
// Payouts (Stripe Connect Express)
// ---------------------------------------------------------------------------

export const PAYOUT_SCHEDULES: Record<string, Stripe.AccountUpdateParams.Settings.Payouts.Schedule> = {
  daily: { interval: "daily" },
  weekly: { interval: "weekly", weekly_anchor: "monday" },
  monthly: { interval: "monthly", monthly_anchor: 1 },
};

/**
 * The business's Express account, created the first time. Returns its id.
 *
 * Created through Accounts v2: Stripe no longer creates new Connect accounts
 * through v1. Everything after creation (onboarding links, status, payout
 * schedule, transfers, the Express dashboard) uses the v1 calls, which work on
 * v2 accounts. WHA collects its fees; Stripe covers losses (negative balances),
 * the only arrangement Stripe allows the platform today.
 */
export async function ensureConnectAccount(business: any, person: { email?: string | null }): Promise<string> {
  const existing = business.payouts?.stripe_account_id;
  if (existing) return existing;
  const stripe = getStripe();
  const id = String(business._id);
  const email = business.email || person.email;
  if (!email) throw new Error("An email address is needed to set up payouts");
  const account = await stripeV2<{ id: string }>("POST", "/v2/core/accounts", {
    display_name: business.business_name,
    contact_email: email,
    identity: { country: "AU" },
    dashboard: "express",
    defaults: { responsibilities: { fees_collector: "application", losses_collector: "stripe" } },
    configuration: {
      merchant: { capabilities: { card_payments: { requested: true } } },
      recipient: { capabilities: { stripe_balance: { stripe_transfers: { requested: true } } } },
    },
    metadata: { business_id: id },
  });
  // v2 accounts start on a daily schedule; set the business's choice.
  await updatePayoutSchedule(account.id, business.payouts?.schedule ?? "weekly").catch((err) =>
    logger.warn({ err, account: account.id }, "Could not set payout schedule on new Connect account"),
  );
  const claimed = await Business.findOneAndUpdate(
    { _id: id, "payouts.stripe_account_id": null },
    { $set: { "payouts.stripe_account_id": account.id } },
    { new: true },
  ).lean();
  if (claimed) return account.id;

  // Another request connected an account first: keep that one, drop this one.
  await stripe.accounts.del(account.id).catch((err) => logger.warn({ err, account: account.id }, "Could not delete spare Connect account"));
  const current = await Business.findById(id).select("payouts").lean<any>();
  return current.payouts.stripe_account_id;
}

export async function updatePayoutSchedule(accountId: string, schedule: string) {
  await getStripe().accounts.update(accountId, { settings: { payouts: { schedule: PAYOUT_SCHEDULES[schedule] } } });
}

/** Store an account's state on its business when it changed. Returns the business as stored. */
export async function applyConnectAccount(business: any, account: Stripe.Account): Promise<any> {
  const p = business.payouts ?? {};
  const flags = {
    charges_enabled: !!account.charges_enabled,
    payouts_enabled: !!account.payouts_enabled,
    details_submitted: !!account.details_submitted,
  };
  const changed = (Object.keys(flags) as (keyof typeof flags)[]).some((k) => !!p[k] !== flags[k]);
  if (!changed) return business;
  const set = Object.fromEntries(Object.entries(flags).map(([k, v]) => [`payouts.${k}`, v]));
  return (await writeBusiness(String(business._id), set)) ?? business;
}

/** Payout state for owners and admins. `account` adds what only Stripe knows (bank, requirements). */
export function payoutView(business: any, account?: Stripe.Account | null) {
  const p = business.payouts ?? {};
  const banks = (account?.external_accounts?.data ?? []).filter(
    (x): x is Stripe.BankAccount => x.object === "bank_account",
  );
  const bank = banks.find((b) => b.default_for_currency) ?? banks[0];
  const req = account?.requirements;
  return {
    connected: !!p.stripe_account_id,
    details_submitted: !!p.details_submitted,
    charges_enabled: !!p.charges_enabled,
    payouts_enabled: !!p.payouts_enabled,
    schedule: p.schedule ?? "weekly",
    action_required: account ? !!(req?.currently_due?.length || req?.past_due?.length) : null,
    disabled_reason: account ? req?.disabled_reason ?? null : null,
    bank: bank ? { bank_name: bank.bank_name ?? null, last4: bank.last4 } : null,
  };
}

// ---------------------------------------------------------------------------
// Webhook
// ---------------------------------------------------------------------------

export function isBusinessStripeEvent(type: string): boolean {
  return type === "account.updated" || type.startsWith("identity.verification_session.");
}

/** Bring WHA's copy up to date for an ID check or payout account event. Throws so Stripe retries. */
export async function handleBusinessStripeEvent(event: Stripe.Event): Promise<void> {
  if (event.type === "account.updated") {
    const accountId = (event.data.object as Stripe.Account).id;
    const business = await Business.findOne({ "payouts.stripe_account_id": accountId }).lean();
    if (!business) return;
    await applyConnectAccount(business, await getStripe().accounts.retrieve(accountId));
    return;
  }
  const sessionId = (event.data.object as Stripe.Identity.VerificationSession).id;
  if (!(await IdentityVerification.exists({ provider_session_id: sessionId }))) return;
  await applyIdentitySession(await getStripe().identity.verificationSessions.retrieve(sessionId));
}
