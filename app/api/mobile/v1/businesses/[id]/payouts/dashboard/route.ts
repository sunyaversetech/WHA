import { NextRequest } from "next/server";
import { connectToDb } from "@/lib/db";
import { mobileOk, mobileError } from "@/server/lib/mobileResponse";
import { requireMember } from "@/server/lib/mobileBusinessAuth";
import { getStripe, stripeConfigured } from "@/server/lib/stripeClient";
import { stripeFailure } from "@/server/lib/businessStripe";

type Props = { params: Promise<{ id: string }> };

/** A one-time sign-in link to the owner's Stripe Express dashboard (owner only). */
export async function POST(req: NextRequest, { params }: Props) {
  let id = "";
  try {
    await connectToDb();
    id = (await params).id;
    const access = await requireMember(req, id, { roles: ["owner"], allowBlocked: true });
    if (!access.ok) return access.response;
    const payouts = access.business.payouts;
    if (!payouts?.stripe_account_id || !payouts.details_submitted) {
      return mobileError("Set up payouts first", 409, null, "PAYOUTS_NOT_SET_UP");
    }
    if (!stripeConfigured()) {
      return mobileError("Payouts are not available right now", 503, null, "STRIPE_NOT_CONFIGURED");
    }
    const link = await getStripe().accounts.createLoginLink(payouts.stripe_account_id);
    return mobileOk({ url: link.url });
  } catch (error) {
    return stripeFailure(error, { business: id, route: "payouts/dashboard" });
  }
}
