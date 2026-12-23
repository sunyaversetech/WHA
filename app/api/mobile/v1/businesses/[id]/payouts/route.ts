import { NextRequest } from "next/server";
import type Stripe from "stripe";
import { connectToDb } from "@/lib/db";
import { mobileOk, mobileError } from "@/server/lib/mobileResponse";
import { OWNER_ADMIN, requireMember } from "@/server/lib/mobileBusinessAuth";
import { computeChecklist, latestIdentity } from "@/server/lib/businessSetup";
import { getStripe, stripeConfigured } from "@/server/lib/stripeClient";
import { applyConnectAccount, payoutView } from "@/server/lib/businessStripe";
import logger from "@/lib/logger";

type Props = { params: Promise<{ id: string }> };

/**
 * Payout account state, read from Stripe when one is connected (owner or admin).
 * When Stripe cannot be reached the stored state is returned with meta.stale.
 */
export async function GET(req: NextRequest, { params }: Props) {
  try {
    await connectToDb();
    const { id } = await params;
    const access = await requireMember(req, id, { roles: OWNER_ADMIN, allowBlocked: true });
    if (!access.ok) return access.response;

    let business = access.business;
    let account: Stripe.Account | null = null;
    let stale = false;
    const accountId = business.payouts?.stripe_account_id;
    if (accountId) {
      try {
        if (!stripeConfigured()) throw new Error("Stripe is not configured");
        account = await getStripe().accounts.retrieve(accountId);
        business = await applyConnectAccount(business, account);
      } catch (err) {
        logger.warn({ err, business: id }, "Could not read payout account from Stripe");
        stale = true;
      }
    }
    return mobileOk(
      { payouts: payoutView(business, account), checklist: computeChecklist(business, await latestIdentity(id)) },
      stale ? { stale: true } : null,
    );
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}
