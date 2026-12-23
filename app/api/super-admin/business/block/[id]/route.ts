import { getServerSession } from "next-auth";
import { NextRequest, NextResponse } from "next/server";
import { connectToDb } from "@/lib/db";
import User from "@/server/models/Auth.model";
import {
  findBusinessForAdmin,
  mirrorAccountToLegacyBusiness,
  writeBusiness,
} from "@/server/lib/businessAccess";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  if (session.user.category !== "super-admin") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json();
  const { id, isblocked } = body;

  await connectToDb();
  // Shared by the users and businesses tables: the id is an account or a business.
  const user = await User.findById(id).select(
    "-password -token -resetPasswordToken -resetPasswordExpire -verificationTokenExpire",
  );

  if (user) {
    await User.findOneAndUpdate({ _id: id }, { isblocked: isblocked });
    // A legacy business account and its business are blocked together.
    await mirrorAccountToLegacyBusiness(String(user._id), { isblocked: !!isblocked });
    return NextResponse.json(user);
  }

  const business = await findBusinessForAdmin(id);
  if (!business) {
    return NextResponse.json({ error: "User not found" }, { status: 404 });
  }
  await writeBusiness(String(business._id), { isblocked: !!isblocked });
  return NextResponse.json(business);
}
