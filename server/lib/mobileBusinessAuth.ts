import type { NextResponse } from "next/server";
import { getAuthUserDetailed } from "./getAuthUser";
import type { AuthUser } from "./authUser";
import { resolveActingBusiness } from "./businessAccess";
import { mobileError } from "./mobileResponse";
import { MEMBER_ROLES, type MemberRole } from "@/server/models/BusinessMember.model";
import User from "@/server/models/Auth.model";

// Access check for /api/mobile/v1/businesses/:id/* routes, where the business
// is named in the path (the X-Business-Id header is for the shared dashboard
// routes). Errors use the mobile envelope.

export type MemberAccess =
  | { ok: true; person: AuthUser; business: any; role: MemberRole }
  | { ok: false; response: NextResponse };

export const OWNER_ADMIN: MemberRole[] = ["owner", "admin"];

export async function requireSignedIn(req: Request): Promise<{ ok: true; person: AuthUser } | { ok: false; response: NextResponse }> {
  const auth = await getAuthUserDetailed(req);
  if (!auth.user) {
    const status = auth.reason === "ACCOUNT_BLOCKED" ? 403 : 401;
    return { ok: false, response: mobileError("Unauthorized", status, null, auth.reason) };
  }
  return { ok: true, person: auth.user };
}

export async function requireMember(
  req: Request,
  businessId: string,
  options: { roles?: readonly MemberRole[]; allowBlocked?: boolean } = {},
): Promise<MemberAccess> {
  const signedIn = await requireSignedIn(req);
  if (!signedIn.ok) return signedIn;
  const person = signedIn.person;

  const acting = await resolveActingBusiness(
    { id: person.id, category: person.category, active_business_id: person.active_business_id ?? null },
    businessId,
  );
  if (!acting.ok) {
    return acting.code === "NOT_MEMBER"
      ? { ok: false, response: mobileError("You are not a member of this business", 403, null, "NOT_MEMBER") }
      : { ok: false, response: mobileError("Business not found", 404, null, "BUSINESS_NOT_FOUND") };
  }
  const roles = options.roles ?? MEMBER_ROLES;
  if (!roles.includes(acting.role)) {
    return {
      ok: false,
      response: mobileError("Your role in this business does not allow this", 403, null, "ROLE_NOT_ALLOWED"),
    };
  }
  if (acting.business.isblocked && !options.allowBlocked) {
    return {
      ok: false,
      response: mobileError("This business has been blocked. Contact WHA support.", 403, null, "BUSINESS_BLOCKED"),
    };
  }
  return { ok: true, person, business: acting.business, role: acting.role };
}

/**
 * Who may own or join a business: not a super-admin or guest, and with a
 * verified email (or a Google or Apple sign-in). Returns the refusal, or null.
 */
export async function refuseUnlessCanHoldBusiness(person: AuthUser, action: "add" | "join"): Promise<NextResponse | null> {
  if (person.category === "super-admin") {
    const what = action === "add" ? "own" : "join";
    return mobileError(`Admin accounts cannot ${what} businesses`, 403, null, "NOT_ALLOWED");
  }
  const account: any = await User.findById(person.id).select("provider emailVerified googleId appleId").lean();
  const verified = !!account?.emailVerified || !!account?.googleId || !!account?.appleId;
  if (!account || account.provider === "guest" || !verified) {
    const what = action === "add" ? "adding a business" : "joining a business";
    return mobileError(`Verify your email before ${what}`, 403, null, "EMAIL_NOT_VERIFIED");
  }
  return null;
}
