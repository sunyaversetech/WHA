import { NextRequest } from "next/server";
import { connectToDb } from "@/lib/db";
import { mobileOk, mobileError } from "@/server/lib/mobileResponse";
import { requireSignedIn } from "@/server/lib/mobileBusinessAuth";
import { savePasskey } from "@/server/lib/passkeys";
import { securitySummary } from "@/server/lib/accountSecurity";

/**
 * Step 2 of adding a passkey: { challenge_id, response, name? }, where
 * `response` is what the phone's passkey prompt returned and `name` is how the
 * passkey shows in the list ("iPhone"). 201 with the security summary.
 */
export async function POST(req: NextRequest) {
  try {
    await connectToDb();
    const signedIn = await requireSignedIn(req);
    if (!signedIn.ok) return signedIn.response;
    const body = await req.json().catch(() => null);
    const result = await savePasskey(signedIn.person.id, body ?? {});
    if (!result.ok) return mobileError(result.message, result.status, null, result.code);
    return mobileOk(await securitySummary(signedIn.person.id), null, 201);
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}
