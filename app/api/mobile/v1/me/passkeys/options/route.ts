import { NextRequest } from "next/server";
import { connectToDb } from "@/lib/db";
import { mobileOk, mobileError } from "@/server/lib/mobileResponse";
import { requireSignedIn } from "@/server/lib/mobileBusinessAuth";
import { passkeyRegistrationOptions } from "@/server/lib/passkeys";

/**
 * Step 1 of adding a passkey: { challenge_id, options }. Hand `options` to the
 * phone's passkey prompt, then POST its answer to /me/passkeys.
 */
export async function POST(req: NextRequest) {
  try {
    await connectToDb();
    const signedIn = await requireSignedIn(req);
    if (!signedIn.ok) return signedIn.response;
    const result = await passkeyRegistrationOptions(signedIn.person.id);
    if (!result.ok) return mobileError(result.message, result.status, null, result.code);
    return mobileOk({ challenge_id: result.challenge_id, options: result.options });
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}
