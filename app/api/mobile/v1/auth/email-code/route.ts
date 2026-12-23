import { NextRequest } from "next/server";
import { sendSignupCode } from "@/server/lib/signupEmailCode";
import { mobileOk, mobileError } from "@/server/lib/mobileResponse";
import { checkAuthAbuseLimit } from "@/server/lib/mobileRateLimit";

/**
 * Sign-up step 1: email a 6-digit code to an address with no account yet.
 * Body: { email }. Then POST /auth/email-code/verify, then POST /auth/register.
 */
export async function POST(req: NextRequest) {
  try {
    if (!(await checkAuthAbuseLimit(req, "email-code"))) {
      return mobileError("Too many attempts. Please try again later.", 429, null, "RATE_LIMITED");
    }
    const body = await req.json().catch(() => null);
    const result = await sendSignupCode(body?.email);
    if (!result.ok) return mobileError(result.message, result.status, null, result.code);
    return mobileOk({ sent: true });
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}
