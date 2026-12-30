import { NextResponse } from "next/server";
import { connectToDb } from "@/lib/db";
import User from "@/server/models/Auth.model";
import { requireSuperAdmin } from "@/server/lib/superAdminAuth";
import { displayName } from "@/server/lib/support";
import { ADMIN_ACCOUNTS } from "@/server/lib/supportAdmin";

// The admins a ticket can be assigned to: every account that can sign in to
// the console. GET → { data: [{ id, name, email, is_me }] }

export async function GET() {
  try {
    const auth = await requireSuperAdmin();
    if (!auth.ok) return auth.response;

    await connectToDb();
    const admins = await User.find(ADMIN_ACCOUNTS).select("name first_name last_name email").sort({ name: 1, email: 1 }).limit(200).lean<any[]>();

    return NextResponse.json({
      data: admins.map((a) => ({
        id: String(a._id),
        name: displayName(a) || a.email || "Admin",
        email: (a.email ?? null) as string | null,
        is_me: String(a._id) === auth.adminId,
      })),
    });
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || "Internal Server Error" }, { status: 500 });
  }
}
