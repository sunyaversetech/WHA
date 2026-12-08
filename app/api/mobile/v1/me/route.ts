import { NextRequest } from "next/server";
import { getAuthUserDetailed, type AuthRejectReason } from "@/server/lib/getAuthUser";
import { anonymizeAndDeleteAccount } from "@/server/lib/accountDeletion";
import { mobileOk, mobileError } from "@/server/lib/mobileResponse";
import { MobileAuthConfigError } from "@/server/lib/mobileJwt";
import { listPersonBusinesses } from "@/server/lib/businessViews";
import { isObjectIdString, mirrorAccountToLegacyBusiness } from "@/server/lib/businessAccess";
import { toAuthUser } from "@/server/lib/authUser";
import { connectToDb } from "@/lib/db";
import User from "@/server/models/Auth.model";
import BusinessMember from "@/server/models/BusinessMember.model";

// See 04-api-reference.md's Error Codes section — ACCOUNT_BLOCKED is 403 (the
// account is real but rejected); ACCOUNT_NOT_FOUND and TOKEN_INVALID are both 401
// (nothing to authenticate as / not authenticated at all).
function statusForReason(reason: AuthRejectReason): number {
  return reason === "ACCOUNT_BLOCKED" ? 403 : 401;
}

export async function GET(req: NextRequest) {
  try {
    const result = await getAuthUserDetailed(req);
    if (!result.user) {
      return mobileError("Unauthorized", statusForReason(result.reason), null, result.reason);
    }
    return mobileOk({ user: result.user, businesses: await listPersonBusinesses(result.user) });
  } catch (error: any) {
    if (error instanceof MobileAuthConfigError) return mobileError(error.message, 500);
    return mobileError(error.message || "Internal Server Error", 500);
  }
}

/**
 * Account deletion (App Store/Play Store requirement). Anonymizes in place rather
 * than hard-deleting — see server/lib/accountDeletion.ts for why (existing
 * Booking/EventTicketPurchase/Review references would otherwise dangle).
 */
export async function DELETE(req: NextRequest) {
  try {
    const result = await getAuthUserDetailed(req);
    if (!result.user) {
      return mobileError("Unauthorized", statusForReason(result.reason), null, result.reason);
    }

    const deleted = await anonymizeAndDeleteAccount(result.user.id);
    if (!deleted) {
      return mobileError("Account not found", 401, null, "ACCOUNT_NOT_FOUND");
    }

    return mobileOk({ success: true });
  } catch (error: any) {
    if (error instanceof MobileAuthConfigError) return mobileError(error.message, 500);
    return mobileError(error.message || "Internal Server Error", 500);
  }
}

/**
 * Update the signed-in person's profile. Body (all optional):
 *   first_name, last_name, phone_number, marketing_opt_in,
 *   active_business_id (a business they are an active member of, or null for
 *   their personal side; the account switcher sets this so the next session
 *   opens where they left off).
 */
export async function PATCH(req: NextRequest) {
  try {
    const result = await getAuthUserDetailed(req);
    if (!result.user) {
      return mobileError("Unauthorized", statusForReason(result.reason), null, result.reason);
    }
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") return mobileError("Invalid request body", 400);
    await connectToDb();

    const set: Record<string, unknown> = {};
    for (const key of ["first_name", "last_name", "phone_number"] as const) {
      if (body[key] === undefined) continue;
      if (typeof body[key] !== "string" || body[key].length > 100) {
        return mobileError(`${key} must be text`, 400, null, "INVALID_FIELD");
      }
      set[key] = body[key].trim();
    }
    if (body.marketing_opt_in !== undefined) set.marketing_opt_in = body.marketing_opt_in === true;
    if (body.active_business_id !== undefined) {
      const id = body.active_business_id;
      if (id !== null) {
        const member =
          isObjectIdString(id) &&
          (await BusinessMember.exists({ business_id: id, user_id: result.user.id, status: "active" }));
        if (!member) return mobileError("You are not a member of that business", 403, null, "NOT_MEMBER");
      }
      set.active_business_id = id;
    }
    if ("first_name" in set || "last_name" in set) {
      const current: any = await User.findById(result.user.id).select("first_name last_name").lean();
      const first = (set.first_name as string | undefined) ?? current?.first_name ?? "";
      const last = (set.last_name as string | undefined) ?? current?.last_name ?? "";
      const name = [first, last].filter(Boolean).join(" ");
      if (name) set.name = name;
    }
    if (!Object.keys(set).length) return mobileError("Nothing to update", 400, null, "NOTHING_TO_UPDATE");

    const updated = await User.findByIdAndUpdate(result.user.id, { $set: set }, { new: true, runValidators: true });
    if (!updated) return mobileError("Account not found", 401, null, "ACCOUNT_NOT_FOUND");
    // A legacy business account's name and phone are also its business's.
    await mirrorAccountToLegacyBusiness(result.user.id, set);
    const user = toAuthUser(updated);
    return mobileOk({ user, businesses: await listPersonBusinesses(user) });
  } catch (error: any) {
    if (error instanceof MobileAuthConfigError) return mobileError(error.message, 500);
    return mobileError(error.message || "Internal Server Error", 500);
  }
}
