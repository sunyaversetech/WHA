import { mobileOk } from "@/server/lib/mobileResponse";
import { readSetting } from "@/server/lib/featureSwitches";

// What the mobile app needs to know before it starts: the oldest app version
// that should keep working, a maintenance message, and which features are
// switched on. Set in the admin console (Platform settings). Public: no
// sign-in needed.
// GET → { data: { min_version: { ios, android }, maintenance_message,
//                 business_registrations_open, reviews_open }, error, meta }
// A version or message that isn't set is null. Each value is its default if
// it can't be read, so this route always answers.

export const dynamic = "force-dynamic";

export async function GET() {
  const [ios, android, message, registrations, reviews] = await Promise.all([
    readSetting("app.min_version_ios"),
    readSetting("app.min_version_android"),
    readSetting("app.maintenance_message"),
    readSetting("registrations.business_open"),
    readSetting("reviews.open"),
  ]);
  const res = mobileOk({
    min_version: { ios: ios || null, android: android || null },
    maintenance_message: message || null,
    business_registrations_open: registrations,
    reviews_open: reviews,
  });
  res.headers.set("Cache-Control", "public, max-age=60");
  return res;
}
