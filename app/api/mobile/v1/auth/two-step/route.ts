import { NextRequest } from "next/server";
import { connectToDb } from "@/lib/db";
import { mobileOk, mobileError } from "@/server/lib/mobileResponse";
import { MobileAuthConfigError } from "@/server/lib/mobileJwt";
import { finishTwoStep } from "@/server/lib/accountSecurity";
import { signInAnswer } from "@/server/lib/mobileSignIn";

/**
 * Finish a log in that asked for two-step verification:
 * { challenge_id, code, deviceId?, platform? } -> the same answer as /auth/login.
 * 400 CODE_INCORRECT, CODE_EXPIRED or TOO_MANY_ATTEMPTS (five tries a code).
 */
export async function POST(req: NextRequest) {
  try {
    await connectToDb();
    const body = await req.json().catch(() => null);
    const result = await finishTwoStep(body?.challenge_id, body?.code);
    if (!result.ok) return mobileError(result.message, result.status, null, result.code);
    const answer = await signInAnswer(result.userId, { deviceId: body?.deviceId, platform: body?.platform });
    if (!answer) return mobileError("Invalid email or password", 401);
    return mobileOk(answer);
  } catch (error: any) {
    if (error instanceof MobileAuthConfigError) return mobileError(error.message, 500);
    return mobileError(error.message || "Internal Server Error", 500);
  }
}
