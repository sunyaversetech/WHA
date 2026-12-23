import { NextRequest } from "next/server";
import { connectToDb } from "@/lib/db";
import User from "@/server/models/Auth.model";
import { mobileOk, mobileError } from "@/server/lib/mobileResponse";
import { requireSignedIn } from "@/server/lib/mobileBusinessAuth";
import { NOTIFICATION_PREFS, prefsOf, type NotificationPref } from "@/server/lib/notify";

// The app's push settings. Every notice still reaches the inbox; these decide
// which ones also go to the phone. "offers" is the account's marketing opt-in.

async function current(id: string) {
  const user: any = await User.findById(id).select("notification_prefs marketing_opt_in").lean();
  return prefsOf(user);
}

export async function GET(req: NextRequest) {
  try {
    await connectToDb();
    const signedIn = await requireSignedIn(req);
    if (!signedIn.ok) return signedIn.response;
    return mobileOk({ settings: await current(signedIn.person.id) });
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}

/** PATCH { booking_updates?, reminders?, messages?, saved_updates?, weekly_picks?, offers? } (booleans). */
export async function PATCH(req: NextRequest) {
  try {
    await connectToDb();
    const signedIn = await requireSignedIn(req);
    if (!signedIn.ok) return signedIn.response;

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return mobileError("Send a JSON object of settings", 400, null, "VALIDATION_ERROR");
    }
    const keys = Object.keys(body);
    const unknown = keys.find((k) => !NOTIFICATION_PREFS.includes(k as NotificationPref));
    if (unknown) return mobileError(`Unknown setting: ${unknown}`, 400, { field: unknown }, "VALIDATION_ERROR");
    const notBool = keys.find((k) => typeof body[k] !== "boolean");
    if (notBool) return mobileError(`${notBool} must be true or false`, 400, { field: notBool }, "VALIDATION_ERROR");
    if (!keys.length) return mobileError("Send at least one setting", 400, null, "VALIDATION_ERROR");

    const set: Record<string, boolean> = {};
    for (const k of keys) set[k === "offers" ? "marketing_opt_in" : `notification_prefs.${k}`] = body[k];
    await User.updateOne({ _id: signedIn.person.id }, { $set: set });
    return mobileOk({ settings: await current(signedIn.person.id) });
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}
