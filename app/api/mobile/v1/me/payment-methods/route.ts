import { NextRequest } from "next/server";
import { connectToDb } from "@/lib/db";
import { mobileOk, mobileError } from "@/server/lib/mobileResponse";
import { requireSignedIn } from "@/server/lib/mobileBusinessAuth";
import { stripeConfigured } from "@/server/lib/stripeClient";
import { customerIdOf, listCards } from "@/server/lib/stripeCustomer";

/** The person's saved cards (Stripe keeps them). */
export async function GET(req: NextRequest) {
  try {
    await connectToDb();
    const signedIn = await requireSignedIn(req);
    if (!signedIn.ok) return signedIn.response;
    if (!stripeConfigured()) return mobileError("Payments are not set up", 503, null, "PAYMENTS_UNAVAILABLE");
    const customer = await customerIdOf(signedIn.person.id);
    return mobileOk({ cards: customer ? await listCards(customer) : [] });
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}
