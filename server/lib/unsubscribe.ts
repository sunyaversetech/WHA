import { createHmac, timingSafeEqual } from "crypto";
import { apiOrigin } from "./appLinks";

// The unsubscribe link in marketing emails. The link carries the account id
// and a signature made with the server's secret, so only a link WHA sent can
// unsubscribe an account, and nobody needs to sign in to use it.

const secret = () => process.env.NEXT_AUTH_SECRET || "";

function sign(userId: string): string {
  return createHmac("sha256", secret()).update(`unsubscribe:${userId}`).digest("base64url");
}

/** True when links can be made: the secret and this site's address are both set. */
export function canMakeUnsubscribeLinks(): boolean {
  return secret().length >= 16 && /^https?:\/\//.test(apiOrigin());
}

export function unsubscribeUrl(userId: string): string {
  return `${apiOrigin()}/api/unsubscribe?u=${encodeURIComponent(userId)}&t=${sign(userId)}`;
}

export function isUnsubscribeToken(userId: string, token: string): boolean {
  if (secret().length < 16 || !/^[a-f0-9]{24}$/.test(userId) || !token) return false;
  const a = Buffer.from(token);
  const b = Buffer.from(sign(userId));
  return a.length === b.length && timingSafeEqual(a, b);
}
