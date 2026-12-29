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
import { recordAudit } from "@/server/lib/audit";
import { sessionActor } from "@/server/lib/auditActor";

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

  // Admin accounts are managed in Admin team & roles (with its lock-out
  // checks), never from the customer and business tables.
  if (user?.category === "super-admin") {
    return NextResponse.json({ error: "Admin accounts are managed in Admin team & roles" }, { status: 403 });
  }

  if (user) {
    await User.findOneAndUpdate({ _id: id }, { isblocked: isblocked });
    // A legacy business account and its business are blocked together.
    await mirrorAccountToLegacyBusiness(String(user._id), { isblocked: !!isblocked });
    const label = user.business_name || user.name || user.email || "an account";
    await recordAudit(sessionActor(session), {
      area: "accounts",
      action: isblocked ? "account.block" : "account.unblock",
      target: { type: "account", id: String(user._id), label: user.email || label },
      summary: `${isblocked ? "Blocked" : "Unblocked"} ${label}`,
      details: { account_type: user.category ?? null, blocked: !!isblocked },
    });
    return NextResponse.json(user);
  }

  const business = await findBusinessForAdmin(id);
  if (!business) {
    return NextResponse.json({ error: "User not found" }, { status: 404 });
  }
  await writeBusiness(String(business._id), { isblocked: !!isblocked });
  await recordAudit(sessionActor(session), {
    area: "accounts",
    action: isblocked ? "business.block" : "business.unblock",
    target: { type: "business", id: String(business._id), label: business.business_name ?? null },
    summary: `${isblocked ? "Blocked" : "Unblocked"} ${business.business_name || "a business"}`,
    details: { blocked: !!isblocked },
  });
  return NextResponse.json(business);
}
