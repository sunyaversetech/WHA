import { NextRequest } from "next/server";
import { connectToDb } from "@/lib/db";
import User from "@/server/models/Auth.model";
import bcrypt from "bcryptjs";
import { issueTokenPair } from "@/server/lib/mobileTokens";
import { toAuthUser } from "@/server/lib/authUser";
import { listPersonBusinesses } from "@/server/lib/businessViews";
import { mobileOk, mobileError } from "@/server/lib/mobileResponse";
import { MobileAuthConfigError } from "@/server/lib/mobileJwt";
import { startTwoStep } from "@/server/lib/accountSecurity";

/**
 * Email and password sign-in. One account per person: there is no
 * user/business choice (emails are unique across accounts). A legacy business
 * account signs in the same way and finds its business in `businesses`.
 * Body: { email, password, deviceId?, platform? }. A `category` sent by an
 * older client is ignored.
 *
 * With two-step verification on, a correct password isn't enough: a code is
 * emailed and the answer is { two_step_required: true, challenge_id, email }
 * (no tokens). The app sends the code to /auth/two-step to finish.
 */
export async function POST(req: NextRequest) {
  try {
    await connectToDb();
    const body = await req.json().catch(() => null);
    const { email, password, deviceId, platform } = body ?? {};

    if (!email || !password) {
      return mobileError("Email and password are required", 400);
    }

    const user = await User.findOne({ email: String(email).toLowerCase() }).select("+password");

    if (!user || !user.password) {
      return mobileError("Invalid email or password", 401);
    }
    const passwordOk = await bcrypt.compare(password, user.password);
    if (!passwordOk) {
      return mobileError("Invalid email or password", 401);
    }

    if (user.two_step_enabled && !user.deletedAt && !user.isblocked) {
      const challenge = await startTwoStep(user);
      if ("ok" in challenge) return mobileError(challenge.message, challenge.status, null, challenge.code);
      return mobileOk({ two_step_required: true, ...challenge });
    }

    const { accessToken, refreshToken, expiresIn } = await issueTokenPair(user, {
      deviceId,
      platform,
    });

    const authUser = toAuthUser(user);
    return mobileOk({
      accessToken,
      refreshToken,
      expiresIn,
      user: authUser,
      businesses: await listPersonBusinesses(authUser),
    });
  } catch (error: any) {
    if (error instanceof MobileAuthConfigError) {
      return mobileError(error.message, 500);
    }
    return mobileError(error.message || "Internal Server Error", 500);
  }
}
