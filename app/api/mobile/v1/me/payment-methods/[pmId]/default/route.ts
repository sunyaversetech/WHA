import { NextRequest } from "next/server";
import { connectToDb } from "@/lib/db";
import { mobileOk, mobileError } from "@/server/lib/mobileResponse";
import { requireSignedIn } from "@/server/lib/mobileBusinessAuth";
import { getStripe, stripeConfigured } from "@/server/lib/stripeClient";
import { customerIdOf, listCards, ownCard } from "@/server/lib/stripeCustomer";

type Props = { params: Promise<{ pmId: string }> };

/** Make a saved card the one offered first. */
export async function POST(req: NextRequest, { params }: Props) {
  try {
    await connectToDb();
    const signedIn = await requireSignedIn(req);
    if (!signedIn.ok) return signedIn.response;
    if (!stripeConfigured()) return mobileError("Payments are not set up", 503, null, "PAYMENTS_UNAVAILABLE");
    const { pmId } = await params;
    const customer = await customerIdOf(signedIn.person.id);
    if (!customer || !(await ownCard(customer, pmId))) return mobileError("Card not found", 404, null, "CARD_NOT_FOUND");
    await getStripe().customers.update(customer, { invoice_settings: { default_payment_method: pmId } });
    return mobileOk({ cards: await listCards(customer) });
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}
