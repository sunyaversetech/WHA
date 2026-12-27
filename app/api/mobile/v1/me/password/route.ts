import { NextRequest } from "next/server";
import { connectToDb } from "@/lib/db";
import User from "@/server/models/Auth.model";
import { mobileOk, mobileError } from "@/server/lib/mobileResponse";
import { requireSignedIn } from "@/server/lib/mobileBusinessAuth";
import { changePassword } from "@/server/lib/accountSecurity";
import { issueTokenPair, revokeAllRefreshTokensForUser } from "@/server/lib/mobileTokens";
import { MobileAuthConfigError } from "@/server/lib/mobileJwt";

/**
 * Change the password: { current_password, new_password, deviceId?, platform? }.
 * An account made with Google or Apple has no password yet and sets its first
 * one without `current_password`. Every other device is signed out; this one
 * gets a new token pair: { accessToken, refreshToken, expiresIn, created }.
 */
export async function POST(req: NextRequest) {
  try {
    await connectToDb();
    const signedIn = await requireSignedIn(req);
    if (!signedIn.ok) return signedIn.response;
    const body = await req.json().catch(() => null);
    const result = await changePassword(signedIn.person.id, body?.current_password, body?.new_password);
    if (!result.ok) return mobileError(result.message, result.status, null, result.code);

    await revokeAllRefreshTokensForUser(signedIn.person.id);
    const user = await User.findById(signedIn.person.id);
    const pair = await issueTokenPair(user, { deviceId: body?.deviceId, platform: body?.platform });
    return mobileOk({ ...pair, created: result.created });
  } catch (error: any) {
    if (error instanceof MobileAuthConfigError) return mobileError(error.message, 500);
    return mobileError(error.message || "Internal Server Error", 500);
  }
}
