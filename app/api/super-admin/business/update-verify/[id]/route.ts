import { getServerSession } from "next-auth";
import { NextRequest, NextResponse } from "next/server";
import { connectToDb } from "@/lib/db";
import { findBusinessForAdmin, setBusinessVerified } from "@/server/lib/businessAccess";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  if (session.user.category !== "super-admin") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json();
  const { id, verified } = body;

  await connectToDb();
  const business = await findBusinessForAdmin(id);

  if (!business) {
    return NextResponse.json({ error: "User not found" }, { status: 404 });
  }
  // Verified means live; unverified goes back to review. Mirrored to a legacy account.
  await setBusinessVerified(
    String(business._id),
    verified === true || verified === "true",
    session.user.person_id ?? session.user.id,
  );
  return NextResponse.json(business);
}
