import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";

// Console roles. "super" can do everything. "admin" is the limited role: it
// cannot open money (payouts, fees, rewards), the admin team or platform
// settings. Accounts made before roles existed have no role and are "super".
export type AdminRole = "super" | "admin";

export type SuperAdminAuth =
  | { ok: true; adminId: string; role: AdminRole; name: string; email: string }
  | { ok: false; response: NextResponse };

/**
 * The signed-in console admin, or a 401 response. With `superOnly`, a limited
 * admin gets a 403. The session's account type and role are re-read from the
 * database on every request (see the jwt callback), so removing someone's
 * access or changing their role takes effect straight away.
 */
export async function requireSuperAdmin(opts: { superOnly?: boolean } = {}): Promise<SuperAdminAuth> {
  const session = await getServerSession(authOptions);
  const adminId = session?.user?.person_id ?? session?.user?.id;
  if (!session || session.user.category !== "super-admin" || !adminId || !mongoose.isValidObjectId(adminId)) {
    return { ok: false, response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  }
  const role: AdminRole = session.user.admin_role === "admin" ? "admin" : "super";
  if (opts.superOnly && role !== "super") {
    return { ok: false, response: NextResponse.json({ error: "Your admin role can't open this section", code: "SUPER_ONLY" }, { status: 403 }) };
  }
  return { ok: true, adminId: String(adminId), role, name: session.user.name ?? "", email: session.user.email ?? "" };
}
