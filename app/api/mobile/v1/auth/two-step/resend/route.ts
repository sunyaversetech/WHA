import { NextRequest } from "next/server";
import { connectToDb } from "@/lib/db";
import { mobileOk, mobileError } from "@/server/lib/mobileResponse";
import { resendTwoStep } from "@/server/lib/accountSecurity";

/** Email a new code for an open two-step challenge: { challenge_id } -> { challenge_id, email }. 429 TOO_MANY_CODES after a few. */
export async function POST(req: NextRequest) {
  try {
    await connectToDb();
    const body = await req.json().catch(() => null);
    const result = await resendTwoStep(body?.challenge_id);
    if ("ok" in result) return mobileError(result.message, result.status, null, result.code);
    return mobileOk(result);
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}
