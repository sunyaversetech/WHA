import { NextRequest } from "next/server";
import { connectToDb } from "@/lib/db";
import User from "@/server/models/Auth.model";
import { mobileOk, mobileError } from "@/server/lib/mobileResponse";
import { requireSignedIn } from "@/server/lib/mobileBusinessAuth";
import { getStripe, stripeConfigured } from "@/server/lib/stripeClient";
import { ensureCustomer, sheetKeys } from "@/server/lib/stripeCustomer";

/**
 * Add a card: returns a SetupIntent for the app's payment sheet (setup mode).
 * Stripe saves the card to the person's customer; list them with GET.
 */
export async function POST(req: NextRequest) {
  try {
    await connectToDb();
    const signedIn = await requireSignedIn(req);
    if (!signedIn.ok) return signedIn.response;
    if (!stripeConfigured()) return mobileError("Payments are not set up", 503, null, "PAYMENTS_UNAVAILABLE");
    const person = signedIn.person;
    const account: any = await User.findById(person.id).select("provider").lean();
    if (account?.provider === "guest") return mobileError("Create an account to save cards", 403, null, "GUEST_ACCOUNT");
    const customer = await ensureCustomer({ id: person.id, email: person.email, name: person.name });
    const intent = await getStripe().setupIntents.create({
      customer,
      usage: "off_session",
      automatic_payment_methods: { enabled: true },
      metadata: { user_id: person.id },
    });
    return mobileOk({ setup_intent_client_secret: intent.client_secret, ...(await sheetKeys(customer)) }, null, 201);
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}
