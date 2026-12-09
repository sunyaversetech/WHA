import { NextRequest } from "next/server";
import mongoose from "mongoose";
import { connectToDb } from "@/lib/db";
import Business from "@/server/models/Business.model";
import BusinessFollow from "@/server/models/BusinessFollow.model";
import { mobileOk, mobileError } from "@/server/lib/mobileResponse";
import { requireSignedIn } from "@/server/lib/mobileBusinessAuth";
import { isPubliclyVisible } from "@/server/lib/businessSetup";

// Follow a business or organiser to hear about its new events.

type Props = { params: Promise<{ businessId: string }> };

async function visibleBusiness(id: string) {
  if (!mongoose.isValidObjectId(id)) return null;
  const b: any = await Business.findById(id).select("status verification isblocked deletedAt").lean();
  return b && isPubliclyVisible(b) && !b.isblocked && !b.deletedAt ? b : null;
}

async function state(userId: string, businessId: unknown) {
  const [following, followers] = await Promise.all([
    BusinessFollow.exists({ user_id: userId, business_id: businessId }),
    BusinessFollow.countDocuments({ business_id: businessId }),
  ]);
  return { business_id: String(businessId), following: !!following, followers };
}

export async function GET(req: NextRequest, { params }: Props) {
  try {
    await connectToDb();
    const signedIn = await requireSignedIn(req);
    if (!signedIn.ok) return signedIn.response;
    const { businessId } = await params;
    const b = await visibleBusiness(businessId);
    if (!b) return mobileError("Business not found", 404, null, "BUSINESS_NOT_FOUND");
    return mobileOk(await state(signedIn.person.id, b._id));
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}

/** Follow (safe to repeat). */
export async function PUT(req: NextRequest, { params }: Props) {
  try {
    await connectToDb();
    const signedIn = await requireSignedIn(req);
    if (!signedIn.ok) return signedIn.response;
    const { businessId } = await params;
    const b = await visibleBusiness(businessId);
    if (!b) return mobileError("Business not found", 404, null, "BUSINESS_NOT_FOUND");
    await BusinessFollow.updateOne(
      { user_id: signedIn.person.id, business_id: b._id },
      { $setOnInsert: { created_at: new Date() } },
      { upsert: true },
    ).catch((err: any) => {
      // Two taps at once: the other one made the row.
      if (err?.code !== 11000) throw err;
    });
    return mobileOk(await state(signedIn.person.id, b._id));
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}

/** Unfollow (safe to repeat; works even if the business is gone). */
export async function DELETE(req: NextRequest, { params }: Props) {
  try {
    await connectToDb();
    const signedIn = await requireSignedIn(req);
    if (!signedIn.ok) return signedIn.response;
    const { businessId } = await params;
    if (!mongoose.isValidObjectId(businessId)) return mobileError("Business not found", 404, null, "BUSINESS_NOT_FOUND");
    await BusinessFollow.deleteOne({ user_id: signedIn.person.id, business_id: businessId });
    return mobileOk(await state(signedIn.person.id, new mongoose.Types.ObjectId(businessId)));
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}
