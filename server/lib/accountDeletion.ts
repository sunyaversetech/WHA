import User from "@/server/models/Auth.model";
import { revokeAllRefreshTokensForUser } from "./mobileTokens";
import { mirrorAccountToLegacyBusiness } from "./businessAccess";
import Passkey from "@/server/models/Passkey.model";
import ClientNote from "@/server/models/ClientNote.model";
import CalendarFeed from "@/server/models/CalendarFeed.model";

/**
 * Anonymize-in-place account deletion (the chosen approach for DELETE /me — see the
 * Phase 1 plan). The User document and its `_id` are kept, since Booking,
 * EventTicketPurchase and Review all reference `user`/`user_id` as an ObjectId with
 * `.populate()` calls throughout the business dashboard — a true hard delete would
 * leave every one of those dangling. Instead: wipe PII, replace the (unique) email
 * with a collision-proof placeholder, remove googleId/appleId/password so the
 * account can never be logged into again by any method, set `deletedAt`, and revoke
 * every outstanding refresh token immediately.
 *
 * `business_name` is deliberately left untouched — it's a unique, non-sparse index,
 * scope here is limited to what was explicitly asked for (email placeholder,
 * unset googleId/appleId) plus the obviously-PII fields "anonymize" implies (name,
 * phone, image, location, city_name), not a broader business-identity cleanup.
 */
export async function anonymizeAndDeleteAccount(userId: string): Promise<boolean> {
  const wiped = {
    name: "Deleted User",
    email: `deleted+${userId}@invalid`,
    phone_number: "",
    image: "",
    location: "",
    city_name: "",
    deletedAt: new Date(),
  };
  const result = await User.findByIdAndUpdate(
    userId,
    {
      $set: wiped,
      $unset: { googleId: "", appleId: "", password: "", two_step_enabled: "" },
    },
    { new: true, runValidators: false },
  );

  if (!result) return false;

  // A legacy business account's business carries the same details: wipe them there too.
  await mirrorAccountToLegacyBusiness(userId, wiped);

  // Passkeys are a way in too.
  await Passkey.deleteMany({ user_id: userId });

  // Notes businesses kept about this person are personal information too.
  await ClientNote.deleteMany({ client_id: userId });
  // Their private calendar address stops working with the account.
  await CalendarFeed.deleteMany({ kind: "user", owner_id: String(userId) });

  await revokeAllRefreshTokensForUser(userId);
  return true;
}
