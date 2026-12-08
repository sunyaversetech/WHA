import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { connectToDb } from "@/lib/db";
import User from "@/server/models/Auth.model";
import { verifyAccessToken } from "./mobileJwt";
import { toAuthUser, type AuthUser, type AuthRejectReason } from "./authUser";

// Re-exported for existing importers (e.g. /me/route.ts) — the type now lives in
// authUser.ts so mobileTokens.ts can share it without importing this file.
export type { AuthRejectReason };

export type AuthUserResult =
  | {
      user: AuthUser;
      reason?: undefined;
      viaBearer: boolean;
      /**
       * Web only: the business a business-mode session acts for (the website's
       * `session.user.id` in business mode), or null for a personal session.
       * Always null for bearer requests, which name a business per request.
       */
      sessionBusinessId: string | null;
    }
  | { user: null; reason: AuthRejectReason; viaBearer: boolean; sessionBusinessId?: undefined };

/**
 * The single identity check both the web app's session cookie and the mobile app's
 * bearer token go through. Checks `Authorization: Bearer` FIRST — when present, it's
 * used exclusively and any session cookie on the same request is ignored entirely
 * (a request carrying both is only ever a mobile client that happens to also be
 * holding a stray/unrelated cookie, never a signal to prefer the cookie). Only when
 * no bearer header is present does this fall back to the existing NextAuth session
 * (read-only — this never touches app/api/auth/[...nextauth]/route.ts). Web never
 * sends an Authorization header, so this reordering is a no-op for the web path:
 * every web request still falls straight through to the session check exactly as
 * before. Either path does a FRESH read of the user from Mongo (not just the token's
 * own claims) — this is stricter than the old per-route session checks it replaces,
 * which trusted whatever `isblocked` value happened to be baked into the (possibly
 * stale) JWT session cookie. See the behavior-change note in the Phase 1 rollout
 * summary.
 *
 * Returns a *reason* alongside the null so mobile-facing routes can return a specific
 * error code — ACCOUNT_BLOCKED (403), ACCOUNT_NOT_FOUND (401, covers both "deleted"
 * and "no such user"), or TOKEN_INVALID (401, covers a missing/malformed/expired
 * token and no credentials at all). `viaBearer` is true only when an
 * `Authorization: Bearer` header was actually present (regardless of whether it
 * turned out valid) — routes use this to decide whether a rejection reached them via
 * a mobile bearer attempt (safe to attach the detailed code) or the web session-
 * cookie path / no credentials at all (must keep the exact pre-existing response
 * shape, per the "don't change web behavior" rule).
 *
 * A misconfigured MOBILE_JWT_SECRET throws (MobileAuthConfigError) rather than being
 * swallowed into a generic rejection, so it surfaces as a clear 500 via each route's
 * own catch block instead of masquerading as "not logged in".
 */
export async function getAuthUserDetailed(req: Request): Promise<AuthUserResult> {
  await connectToDb();

  const authHeader =
    req.headers.get("authorization") ?? req.headers.get("Authorization");
  const viaBearer = !!authHeader?.startsWith("Bearer ");

  if (viaBearer) {
    const rawToken = authHeader!.slice("Bearer ".length).trim();
    const claims = await verifyAccessToken(rawToken);
    if (!claims) return { user: null, reason: "TOKEN_INVALID", viaBearer };
    const dbUser = await User.findById(claims.sub);
    if (!dbUser || dbUser.deletedAt) {
      return { user: null, reason: "ACCOUNT_NOT_FOUND", viaBearer };
    }
    if (dbUser.isblocked) {
      return { user: null, reason: "ACCOUNT_BLOCKED", viaBearer };
    }
    return { user: toAuthUser(dbUser), viaBearer, sessionBusinessId: null };
  }

  const session = await getServerSession(authOptions);
  const sessionUser = session?.user as
    | { id?: string; person_id?: string; mode?: string }
    | undefined;
  // In a business-mode web session `id` is the business; the person is
  // `person_id` (see the jwt callback). For a legacy business account both are
  // the same id.
  const personId = sessionUser?.person_id ?? sessionUser?.id;
  if (personId) {
    const dbUser = await User.findById(personId);
    if (!dbUser || dbUser.deletedAt) {
      return { user: null, reason: "ACCOUNT_NOT_FOUND", viaBearer: false };
    }
    if (dbUser.isblocked) {
      return { user: null, reason: "ACCOUNT_BLOCKED", viaBearer: false };
    }
    const sessionBusinessId =
      sessionUser?.mode === "business"
        ? String(sessionUser.id)
        : !sessionUser?.mode && dbUser.category === "business"
          ? String(dbUser._id) // session issued before business mode existed
          : null;
    return { user: toAuthUser(dbUser), viaBearer: false, sessionBusinessId };
  }

  return { user: null, reason: "TOKEN_INVALID", viaBearer: false };
}

/**
 * Thin wrapper preserving the original `AuthUser | null` shape — every already-
 * swapped consumer route that doesn't need the detailed reason keeps calling this
 * exact function, unchanged, so their web response bodies are provably identical to
 * before this phase.
 */
export async function getAuthUser(req: Request): Promise<AuthUser | null> {
  const result = await getAuthUserDetailed(req);
  return result.user;
}

/**
 * The NextResponse for a bearer-token rejection, used ONLY when
 * `getAuthUserDetailed`'s result has `viaBearer: true` — the web (cookie or no
 * credentials) case must keep using each route's own pre-existing response
 * unchanged, never this. `messageKey` matches whichever top-level field that
 * specific route already used for its error string ("error" or "message"), so the
 * only thing that changes for the mobile bearer path is that field's value going
 * from a bare string to `{message, code}`.
 */
export function bearerRejectionResponse(
  reason: AuthRejectReason,
  messageKey: "error" | "message" = "error",
): NextResponse {
  const status = reason === "ACCOUNT_BLOCKED" ? 403 : 401;
  return NextResponse.json(
    { [messageKey]: { message: "Unauthorized", code: reason } },
    { status },
  );
}
