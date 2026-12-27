import { NextRequest } from "next/server";
import { connectToDb } from "@/lib/db";
import { mobileOk, mobileError } from "@/server/lib/mobileResponse";
import { requireSignedIn } from "@/server/lib/mobileBusinessAuth";
import { securitySummary, setTwoStep } from "@/server/lib/accountSecurity";

// The app's Privacy & security page.

/** { email, has_password, two_step, passkeys: [{id, name, created_at, last_used_at, synced}], passkeys_available } */
export async function GET(req: NextRequest) {
  try {
    await connectToDb();
    const signedIn = await requireSignedIn(req);
    if (!signedIn.ok) return signedIn.response;
    return mobileOk(await securitySummary(signedIn.person.id));
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}

/**
 * Two-step verification on or off.
 *   Off:        { two_step: false, password }
 *   On, step 1: { two_step: true, password }  -> { pending: { challenge_id, email } } (a code is emailed)
 *   On, step 2: { two_step: true, challenge_id, code }
 * Answers with the summary (plus `pending` after step 1).
 */
export async function PATCH(req: NextRequest) {
  try {
    await connectToDb();
    const signedIn = await requireSignedIn(req);
    if (!signedIn.ok) return signedIn.response;
    const body = await req.json().catch(() => null);
    if (!body || typeof body.two_step !== "boolean") {
      return mobileError("two_step must be true or false", 400, null, "VALIDATION_ERROR");
    }
    const result = await setTwoStep(signedIn.person.id, body);
    if (!result.ok) return mobileError(result.message, result.status, null, result.code);
    return mobileOk({ ...(await securitySummary(signedIn.person.id)), pending: result.pending ?? null });
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}
