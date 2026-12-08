import { NextRequest } from "next/server";
import { connectToDb } from "@/lib/db";
import User from "@/server/models/Auth.model";
import Business from "@/server/models/Business.model";
import BusinessMember from "@/server/models/BusinessMember.model";
import { mobileOk, mobileError } from "@/server/lib/mobileResponse";
import { requireSignedIn } from "@/server/lib/mobileBusinessAuth";

/**
 * Open invites to the signed-in person's email, newest first. Accept or
 * decline with POST /invites/:id/accept or /decline.
 */
export async function GET(req: NextRequest) {
  try {
    await connectToDb();
    const auth = await requireSignedIn(req);
    if (!auth.ok) return auth.response;
    const email = auth.person.email?.toLowerCase();
    if (!email) return mobileOk({ invites: [] });

    const invites = await BusinessMember.find({
      invite_email: email,
      status: "invited",
      invite_expires_at: { $gt: new Date() },
    })
      .sort({ invite_sent_at: -1 })
      .lean<any[]>();
    const businesses = await Business.find({ _id: { $in: invites.map((i) => i.business_id) }, status: { $ne: "closed" } })
      .select("business_name slug image city mode")
      .lean<any[]>();
    const inviters = await User.find({ _id: { $in: invites.map((i) => i.invited_by).filter(Boolean) } })
      .select("name")
      .lean<any[]>();
    const bizById = new Map(businesses.map((b) => [String(b._id), b]));
    const nameById = new Map(inviters.map((u) => [String(u._id), u.name]));

    return mobileOk({
      invites: invites
        .filter((i) => bizById.has(String(i.business_id)))
        .map((i) => {
          const b = bizById.get(String(i.business_id));
          return {
            id: String(i._id),
            role: i.role,
            business: { id: String(b._id), name: b.business_name, slug: b.slug ?? null, image: b.image ?? null, city: b.city ?? null, mode: b.mode ?? null },
            invited_by: i.invited_by ? nameById.get(String(i.invited_by)) ?? null : null,
            sent_at: i.invite_sent_at ?? i.createdAt,
            expires_at: i.invite_expires_at,
          };
        }),
    });
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}
