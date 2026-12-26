import User from "@/server/models/Auth.model";
import { issueTokenPair } from "./mobileTokens";
import { toAuthUser } from "./authUser";
import { listPersonBusinesses } from "./businessViews";

/**
 * The answer every completed app sign-in gives: a token pair, the person and
 * their businesses. Null when the account is gone or blocked.
 */
export async function signInAnswer(userId: string, device: { deviceId?: string; platform?: string }) {
  const user = await User.findById(userId);
  if (!user || user.deletedAt || user.isblocked) return null;
  const pair = await issueTokenPair(user, device);
  const authUser = toAuthUser(user);
  return { ...pair, user: authUser, businesses: await listPersonBusinesses(authUser) };
}
