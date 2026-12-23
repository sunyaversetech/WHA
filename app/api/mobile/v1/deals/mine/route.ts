import { NextRequest } from "next/server";
import { connectToDb } from "@/lib/db";
import { mobileOk, mobileError } from "@/server/lib/mobileResponse";
import { requireSignedIn } from "@/server/lib/mobileBusinessAuth";
import { myDeals } from "@/server/lib/deals";

/** My deals: GET ?status=active|used|expired (default: all), newest claim first. */
export async function GET(req: NextRequest) {
  try {
    await connectToDb();
    const signedIn = await requireSignedIn(req);
    if (!signedIn.ok) return signedIn.response;
    const status = new URL(req.url).searchParams.get("status");
    if (status && !["active", "used", "expired"].includes(status)) {
      return mobileError('status must be "active", "used" or "expired"', 400, { field: "status" }, "VALIDATION_ERROR");
    }
    const all = await myDeals(signedIn.person.id);
    const counts = { active: 0, used: 0, expired: 0 };
    for (const d of all) counts[d.status]++;
    return mobileOk({ items: status ? all.filter((d) => d.status === status) : all }, { counts });
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}
