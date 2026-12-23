import { NextRequest } from "next/server";
import { connectToDb } from "@/lib/db";
import Business from "@/server/models/Business.model";
import BusinessFollow from "@/server/models/BusinessFollow.model";
import { mobileOk, mobileError } from "@/server/lib/mobileResponse";
import { requireSignedIn } from "@/server/lib/mobileBusinessAuth";
import { isPubliclyVisible } from "@/server/lib/businessSetup";

/** The businesses and organisers the person follows, newest first. */
export async function GET(req: NextRequest) {
  try {
    await connectToDb();
    const signedIn = await requireSignedIn(req);
    if (!signedIn.ok) return signedIn.response;
    const rows = await BusinessFollow.find({ user_id: signedIn.person.id }).sort({ created_at: -1 }).limit(500).lean<any[]>();
    const businesses = await Business.find({ _id: { $in: rows.map((r) => r.business_id) } })
      .select("business_name slug image city_name status verification isblocked deletedAt")
      .lean<any[]>();
    const byId = new Map(businesses.map((b) => [String(b._id), b]));
    const items = rows
      .map((r) => byId.get(String(r.business_id)))
      .filter((b) => b && isPubliclyVisible(b) && !b.isblocked && !b.deletedAt)
      .map((b) => ({ id: String(b._id), name: b.business_name, slug: b.slug ?? null, image: b.image ?? null, city: b.city_name ?? null }));
    return mobileOk({ items });
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}
