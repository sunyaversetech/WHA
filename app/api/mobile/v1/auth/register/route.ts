import { NextRequest } from "next/server";
import { createCredentialsAccount } from "@/server/lib/accountCreation";
import { issueTokenPair } from "@/server/lib/mobileTokens";
import { toAuthUser } from "@/server/lib/authUser";
import { mobileOk, mobileError } from "@/server/lib/mobileResponse";
import { checkAuthAbuseLimit } from "@/server/lib/mobileRateLimit";
import { MobileAuthConfigError, assertMobileJwtConfigured } from "@/server/lib/mobileJwt";

/**
 * Sign-up for a person. Businesses are no longer accounts: they are added
 * from inside a signed-in account (POST /api/mobile/v1/businesses).
 *
 * Body (JSON, or multipart when sending a profile `image`):
 *   first_name, last_name, email, password, marketing_opt_in (bool),
 *   accept_terms (bool), deviceId?, platform?
 * `name` may be sent instead of first_name/last_name. The email must have been
 * verified first with /auth/email-code and /auth/email-code/verify.
 */
export async function POST(req: NextRequest) {
  try {
    const allowed = await checkAuthAbuseLimit(req, "register");
    if (!allowed) {
      return mobileError("Too many registration attempts. Please try again later.", 429);
    }

    // Fail fast on a missing secret BEFORE creating anything — otherwise a
    // misconfigured server creates a real account and then can't issue tokens for
    // it, leaving the person unable to register again with that email and with
    // nothing to show for it either.
    try {
      assertMobileJwtConfigured();
    } catch (err: any) {
      if (err instanceof MobileAuthConfigError) return mobileError(err.message, 500);
      throw err;
    }

    const formData = await readBody(req);
    if (!formData) return mobileError("Invalid request body", 400);

    if (formData.get("category") === "business") {
      return mobileError(
        "Sign up as yourself, then add your business from your account.",
        400,
        null,
        "BUSINESS_SIGNUP_REMOVED",
      );
    }

    const first = ((formData.get("first_name") as string) || "").trim();
    const last = ((formData.get("last_name") as string) || "").trim();
    if (!formData.get("name") && (first || last)) {
      formData.set("name", [first, last].filter(Boolean).join(" "));
    }
    if (formData.get("accept_terms") !== null && formData.get("accpetalltermsandcondition") === null) {
      formData.set("accpetalltermsandcondition", String(formData.get("accept_terms")));
    }
    const deviceId = (formData.get("deviceId") as string) || undefined;
    const platform = (formData.get("platform") as string) || undefined;

    const result = await createCredentialsAccount("user", formData);
    if (!result.ok) {
      return mobileError(result.message, result.status);
    }

    // The account now exists — from here on we never delete it or treat a failure
    // as the registration itself having failed. If token issuance still fails for
    // some other reason (e.g. a transient DB error on the RefreshToken write), tell
    // the client the account is real and to log in instead, rather than a bare 500.
    try {
      const { accessToken, refreshToken, expiresIn } = await issueTokenPair(
        result.user,
        { deviceId, platform },
      );
      return mobileOk({
        accessToken,
        refreshToken,
        expiresIn,
        user: toAuthUser(result.user),
        businesses: [],
      }, null, 201);
    } catch {
      return mobileOk(
        { user: toAuthUser(result.user), tokens: null },
        { message: "Account created, please log in" },
        201,
      );
    }
  } catch (error: any) {
    if (error instanceof MobileAuthConfigError) {
      return mobileError(error.message, 500);
    }
    return mobileError(error.message || "Internal Server Error", 500);
  }
}

/** JSON or multipart, as FormData (what createCredentialsAccount reads). */
async function readBody(req: NextRequest): Promise<FormData | null> {
  const type = req.headers.get("content-type") || "";
  if (type.includes("multipart/form-data") || type.includes("application/x-www-form-urlencoded")) {
    return req.formData().catch(() => null);
  }
  const json = await req.json().catch(() => null);
  if (!json || typeof json !== "object") return null;
  const fd = new FormData();
  for (const [k, v] of Object.entries(json)) {
    if (v === undefined || v === null) continue;
    fd.set(k, typeof v === "string" ? v : String(v));
  }
  return fd;
}
