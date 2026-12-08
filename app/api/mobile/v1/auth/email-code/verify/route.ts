import { NextRequest } from "next/server";
import { verifySignupCode } from "@/server/lib/signupEmailCode";
import { mobileOk, mobileError } from "@/server/lib/mobileResponse";
import { checkAuthAbuseLimit } from "@/server/lib/mobileRateLimit";

/**
 * Sign-up step 2: check the emailed code. Body: { email, code }. The email may
 * then register (POST /auth/register) for the next 30 minutes.
 */
export async function POST(req: NextRequest) {
  try {
    if (!(await checkAuthAbuseLimit(req, "email-code"))) {
      return mobileError("Too many attempts. Please try again later.", 429, null, "RATE_LIMITED");
    }
    const body = await req.json().catch(() => null);
    const result = await verifySignupCode(body?.email, body?.code);
    if (!result.ok) return mobileError(result.message, result.status, null, result.code);
    return mobileOk({ verified: true });
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}
