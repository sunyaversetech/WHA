import { getServerSession } from "next-auth";
import { NextRequest, NextResponse } from "next/server";
import { connectToDb } from "@/lib/db";
import User from "@/server/models/Auth.model";
import Business from "@/server/models/Business.model";
import BusinessMember from "@/server/models/BusinessMember.model";
import { deleteLegacyBusinessOf, findBusinessForAdmin } from "@/server/lib/businessAccess";
import Event from "@/server/models/Event.model";
import { Deal } from "@/server/models/DealSchema.model";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { recordAudit } from "@/server/lib/audit";
import { sessionActor } from "@/server/lib/auditActor";

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  const body = await req.json();
  const { id } = body;
  if (!session)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  if (session.user.category !== "super-admin") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  await connectToDb();
  // Shared by the users and businesses tables: the id is an account or a business.
  const user = await User.findOne({ _id: id }).select(
    "-password -token -resetPasswordToken -resetPasswordExpire -verificationTokenExpire",
  );

  // Admin accounts are managed in Admin team & roles (with its lock-out
  // checks), never from the customer and business tables.
  if (user?.category === "super-admin") {
    return NextResponse.json({ error: "Admin accounts are managed in Admin team & roles" }, { status: 403 });
  }

  if (user) {
    await Event.deleteMany({ user: user._id });
    await Deal.deleteMany({ user: user._id });
    await User.findByIdAndDelete(user._id);
    // A legacy business account's business and memberships go with it.
    await deleteLegacyBusinessOf(String(user._id));
    const label = user.business_name || user.name || user.email || "an account";
    await recordAudit(sessionActor(session), {
      area: "accounts",
      action: "account.delete",
      target: { type: "account", id: String(user._id), label: user.email || label },
      summary: `Deleted the account ${label}, with its events and deals`,
      details: { account_type: user.category ?? null },
    });
    return NextResponse.json(user);
  }

  const business = await findBusinessForAdmin(id);
  if (!business) {
    return NextResponse.json({ error: "User not found" }, { status: 404 });
  }
  await Event.deleteMany({ user: business._id });
  await Deal.deleteMany({ user: business._id });
  await Promise.all([
    Business.deleteOne({ _id: business._id }),
    BusinessMember.deleteMany({ business_id: business._id }),
  ]);
  await recordAudit(sessionActor(session), {
    area: "accounts",
    action: "business.delete",
    target: { type: "business", id: String(business._id), label: business.business_name ?? null },
    summary: `Deleted the business ${business.business_name || "(no name)"}, with its events, deals and team`,
  });
  return NextResponse.json(business);
}
