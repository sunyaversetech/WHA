import { NextRequest } from "next/server";
import { connectToDb } from "@/lib/db";
import { mobileOk, mobileError } from "@/server/lib/mobileResponse";
import { requireSignedIn } from "@/server/lib/mobileBusinessAuth";
import { listPersonBusinesses } from "@/server/lib/businessViews";
import { unreadCount } from "@/server/lib/notify";

/** Unread counts for the account switcher: the person's own, and each business they're in. */
export async function GET(req: NextRequest) {
  try {
    await connectToDb();
    const signedIn = await requireSignedIn(req);
    if (!signedIn.ok) return signedIn.response;
    const person = signedIn.person;
    const businesses = await listPersonBusinesses(person);
    const [personal, counts] = await Promise.all([
      unreadCount({ user_id: person.id }),
      Promise.all(businesses.map((b) => unreadCount({ business_id: b.id, staff: b.role === "staff" }))),
    ]);
    return mobileOk({
      personal,
      businesses: businesses.map((b, i) => ({ business_id: b.id, name: b.name, unread: counts[i] })),
    });
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}
