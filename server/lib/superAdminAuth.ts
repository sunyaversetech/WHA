import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";

/** The signed-in super admin's id, or a 401 response. */
export async function requireSuperAdmin(): Promise<{ ok: true; adminId: string } | { ok: false; response: NextResponse }> {
  const session = await getServerSession(authOptions);
  const adminId = session?.user?.person_id ?? session?.user?.id;
  if (!session || session.user.category !== "super-admin" || !adminId || !mongoose.isValidObjectId(adminId)) {
    return { ok: false, response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  }
  return { ok: true, adminId: String(adminId) };
}
