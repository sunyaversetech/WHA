import { connectToDb } from "@/lib/db";
import { findBusinessForAdmin, writeBusiness } from "@/server/lib/businessAccess";
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { NextResponse } from "next/server";

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || session.user.category !== "super-admin") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    await connectToDb();
    const body = await req.json();
    const { sponser, id } = body;
    const business = await findBusinessForAdmin(id);
    if (!business) {
      return NextResponse.json({ message: "Business not found" }, { status: 404 });
    }
    // Written to the business and mirrored to a legacy account. (This used to
    // upsert, which could create a stray account for an unknown id.)
    const newSponsor = await writeBusiness(String(business._id), {
      isSponsor: sponser === true || sponser === "true",
    });
    return NextResponse.json(
      { data: newSponsor, message: "Sponsor Updated successfully" },
      { status: 201 },
    );
  } catch (error: any) {
    return NextResponse.json({ message: error.message }, { status: 400 });
  }
}
