import { connectToDb } from "@/lib/db";
import Business from "@/server/models/Business.model";
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { NextResponse } from "next/server";

export async function GET() {
  try {
    const session = await getServerSession(authOptions);
    if (!session || session.user.category !== "super-admin") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    await connectToDb();
    // Every business, legacy (same _id as its old account) and new. The
    // legacy field names on Business keep the rows in the shape the table reads.
    const deals = await Business.find({}).sort({
      createdAt: -1,
    });
    return NextResponse.json({
      message: "Business Fetched Scuccessfully",
      data: deals,
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
