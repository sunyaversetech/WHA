import { NextRequest, NextResponse } from "next/server";
import { connectToDb } from "@/lib/db";
import User from "@/server/models/Auth.model";
import { requireSuperAdmin } from "@/server/lib/superAdminAuth";
import { POINT_VALUE_AUD, pointsSummary } from "@/server/lib/points";

// GET ?email= : the account with exactly this email and its points, for the
// "Adjust points" form. Exact match only, so an adjustment can't land on a
// look-alike address.

export async function GET(req: NextRequest) {
  try {
    const auth = await requireSuperAdmin({ superOnly: true });
    if (!auth.ok) return auth.response;

    const email = (req.nextUrl.searchParams.get("email") ?? "").trim().toLowerCase();
    if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json({ error: "Enter a full email address" }, { status: 400 });
    }

    await connectToDb();
    const user: any = await User.findOne({ email, deletedAt: null }).select("name first_name last_name email image category").lean();
    if (!user) return NextResponse.json({ error: "No account uses that email" }, { status: 404 });

    const { balance, pending } = await pointsSummary(String(user._id));
    return NextResponse.json({
      data: {
        id: String(user._id),
        name: user.name || [user.first_name, user.last_name].filter(Boolean).join(" ") || null,
        email: user.email,
        image: user.image ?? null,
        category: user.category ?? null,
        balance,
        pending,
        balance_value: Math.round(balance * POINT_VALUE_AUD * 100) / 100,
      },
    });
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || "Internal Server Error" }, { status: 500 });
  }
}
