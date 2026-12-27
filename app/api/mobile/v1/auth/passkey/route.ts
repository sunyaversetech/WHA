import { NextRequest } from "next/server";
import { connectToDb } from "@/lib/db";
import { mobileOk, mobileError } from "@/server/lib/mobileResponse";
import { MobileAuthConfigError } from "@/server/lib/mobileJwt";
import { verifyPasskeyLogin } from "@/server/lib/passkeys";
import { signInAnswer } from "@/server/lib/mobileSignIn";

/**
 * Step 2 of logging in with a passkey: { challenge_id, response, deviceId?, platform? },
 * where `response` is what the phone's passkey prompt returned. The same answer
 * as /auth/login. A passkey is checked by Face ID, a fingerprint or the screen
 * lock, so two-step verification's emailed code isn't asked for as well.
 */
export async function POST(req: NextRequest) {
  try {
    await connectToDb();
    const body = await req.json().catch(() => null);
    const result = await verifyPasskeyLogin(body ?? {});
    if (!result.ok) return mobileError(result.message, result.status, null, result.code);
    const answer = await signInAnswer(result.userId, { deviceId: body?.deviceId, platform: body?.platform });
    if (!answer) return mobileError("That passkey isn’t on a WHA account any more. Log in another way.", 401, null, "PASSKEY_UNKNOWN");
    return mobileOk(answer);
  } catch (error: any) {
    if (error instanceof MobileAuthConfigError) return mobileError(error.message, 500);
    return mobileError(error.message || "Internal Server Error", 500);
  }
}
