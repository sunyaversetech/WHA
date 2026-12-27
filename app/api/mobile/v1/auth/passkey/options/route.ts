import { connectToDb } from "@/lib/db";
import { mobileOk, mobileError } from "@/server/lib/mobileResponse";
import { passkeyLoginOptions } from "@/server/lib/passkeys";

/**
 * Step 1 of logging in with a passkey: { challenge_id, options }. No account is
 * named: the phone offers the WHA passkeys it holds. 503 PASSKEYS_UNAVAILABLE
 * until passkeys are set up on the server.
 */
export async function POST() {
  try {
    await connectToDb();
    const result = await passkeyLoginOptions();
    if (!result.ok) return mobileError(result.message, result.status, null, result.code);
    return mobileOk({ challenge_id: result.challenge_id, options: result.options });
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}
