import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { authOptions } from "../auth/[...nextauth]/route";
import { connectToDb } from "@/lib/db";
import User from "@/server/models/Auth.model";
import Event from "@/server/models/Event.model";
import { Deal } from "@/server/models/DealSchema.model";
import { Review } from "@/server/models/Review.model";
import { refreshBusinessRating } from "@/server/lib/businessRating";
import { deleteLegacyBusinessOf } from "@/server/lib/businessAccess";

export async function POST() {
  const session = await getServerSession(authOptions);
  if (!session)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  await connectToDb();
  // The person signed in (in a business session, session.user.id is the business).
  const user = await User.findOne({ _id: session.user.person_id ?? session.user.id });

  if (!user) {
    return NextResponse.json({ error: "User not found" }, { status: 404 });
  }
  await Event.deleteMany({ user: user._id });
  await Deal.deleteMany({ user: user._id });
  const reviewed = await Review.distinct("business_id", { user: user._id });
  await Review.deleteMany({ user: user._id });
  for (const key of reviewed) await refreshBusinessRating(key);
  await User.findByIdAndDelete(user._id);
  // A legacy business account's business and memberships go with it.
  await deleteLegacyBusinessOf(String(user._id));
  return NextResponse.json(user);
}
