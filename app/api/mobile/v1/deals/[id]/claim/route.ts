import { NextRequest } from "next/server";
import { connectToDb } from "@/lib/db";
import { mobileOk, mobileError } from "@/server/lib/mobileResponse";
import { requireSignedIn } from "@/server/lib/mobileBusinessAuth";
import { claimDeal } from "@/server/lib/deals";
import { sendEventMultipleTicketEmail } from "@/lib/mail";
import logger from "@/lib/logger";

type Props = { params: Promise<{ id: string }> };

/**
 * Claim a free deal for a code (one per person). 201 with the claim, or 200
 * with the same code when already claimed. 409 DEAL_EXPIRED, DEAL_SOLD_OUT,
 * PAYMENT_REQUIRED (a deal that is bought); 404 DEAL_NOT_FOUND.
 */
export async function POST(req: NextRequest, { params }: Props) {
  try {
    await connectToDb();
    const signedIn = await requireSignedIn(req);
    if (!signedIn.ok) return signedIn.response;
    const person = signedIn.person;
    const { id } = await params;
    const res = await claimDeal(person.id, id);
    if (!res.ok) return mobileError(res.message, res.status, null, res.code);
    if (res.created && person.email) {
      // The website emails the code too; a failed email doesn't undo the claim.
      await sendEventMultipleTicketEmail(person.email, res.deal.title, res.item.codes, person.name || "there").catch((err: unknown) =>
        logger.error({ err }, "Failed to email a claimed deal code"),
      );
    }
    return mobileOk({ deal: res.item, already_claimed: !res.created }, null, res.created ? 201 : 200);
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}
