import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { connectToDb } from "@/lib/db";
import AdminNotification from "@/server/models/AdminNotification.model";
import { adminNotificationView } from "@/server/lib/adminNotify";
import { requireSuperAdmin } from "@/server/lib/superAdminAuth";

/** The super admins' notifications, newest first (50), with this admin's unread count. */
export async function GET() {
  const auth = await requireSuperAdmin();
  if (!auth.ok) return auth.response;
  await connectToDb();
  const me = new mongoose.Types.ObjectId(auth.adminId);
  const [rows, unread_count] = await Promise.all([
    AdminNotification.find({}).sort({ created_at: -1, _id: -1 }).limit(50).lean(),
    AdminNotification.countDocuments({ read_by: { $ne: me } }),
  ]);
  return NextResponse.json({ data: rows.map((n) => adminNotificationView(n, auth.adminId)), unread_count });
}

/** Mark every notification read for the signed-in super admin. */
export async function PATCH() {
  const auth = await requireSuperAdmin();
  if (!auth.ok) return auth.response;
  await connectToDb();
  const me = new mongoose.Types.ObjectId(auth.adminId);
  const result = await AdminNotification.updateMany({ read_by: { $ne: me } }, { $addToSet: { read_by: me } });
  return NextResponse.json({ data: { updated: result.modifiedCount }, unread_count: 0 });
}
