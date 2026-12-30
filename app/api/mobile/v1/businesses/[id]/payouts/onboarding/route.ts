import { NextRequest } from "next/server";
import { connectToDb } from "@/lib/db";
import { mobileOk, mobileError } from "@/server/lib/mobileResponse";
import { requireMember } from "@/server/lib/mobileBusinessAuth";
import { getStripe, stripeConfigured } from "@/server/lib/stripeClient";
import { ensureConnectAccount, stripeFailure, stripeReturnUrl } from "@/server/lib/businessStripe";
import { appReturnTarget, requestOrigin } from "@/server/lib/appLinks";

type Props = { params: Promise<{ id: string }> };

/**
 * A Stripe link where the owner connects a bank account and answers Stripe's
 * questions (owner only). Creates the business's Connect Express account the
 * first time. Links are single use and short lived: ask for a new one each time.
 */
export async function POST(req: NextRequest, { params }: Props) {
  let id = "";
  try {
    await connectToDb();
    id = (await params).id;
    const access = await requireMember(req, id, { roles: ["owner"] });
    if (!access.ok) return access.response;
    if (!stripeConfigured()) {
      return mobileError("Payouts are not available right now", 503, null, "STRIPE_NOT_CONFIGURED");
    }

    // Stripe needs a contact email to open the account.
    if (!access.business.payouts?.stripe_account_id && !access.business.email && !access.person.email) {
      return mobileError("Add an email address to the business before setting up payouts", 409, null, "EMAIL_REQUIRED");
    }
    // Optional { return_to }: where the app wants Stripe to send it back, or
    // "web" when setup was started from the website's Payouts page.
    const wanted = (await req.json().catch(() => null))?.return_to;
    const origin = requestOrigin(req);
    const back = { origin, to: wanted === "web" ? null : appReturnTarget(wanted) };
    const webUrl = (result: "done" | "refresh") => `${origin}/dashboard/payouts?setup=${result}`;
    const accountId = await ensureConnectAccount(access.business, access.person);
    const link = await getStripe().accountLinks.create({
      account: accountId,
      type: "account_onboarding",
      refresh_url: wanted === "web" ? webUrl("refresh") : stripeReturnUrl("payouts", id, "refresh", back),
      return_url: wanted === "web" ? webUrl("done") : stripeReturnUrl("payouts", id, "done", back),
    });
    return mobileOk({ url: link.url, expires_at: new Date(link.expires_at * 1000).toISOString() });
  } catch (error) {
    return stripeFailure(error, { business: id, route: "payouts/onboarding" });
  }
}
