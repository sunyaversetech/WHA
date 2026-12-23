import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { connectToDb } from "@/lib/db";
import AdminNotification from "@/server/models/AdminNotification.model";
import { requireSuperAdmin } from "@/server/lib/superAdminAuth";

type Props = { params: Promise<{ id: string }> };

/** Mark one notification read for the signed-in super admin. */
export async function PATCH(_req: Request, { params }: Props) {
  const auth = await requireSuperAdmin();
  if (!auth.ok) return auth.response;
  const { id } = await params;
  if (!mongoose.isValidObjectId(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  await connectToDb();
  const me = new mongoose.Types.ObjectId(auth.adminId);
  const found = await AdminNotification.findByIdAndUpdate(id, { $addToSet: { read_by: me } }).lean();
  if (!found) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const unread_count = await AdminNotification.countDocuments({ read_by: { $ne: me } });
  return NextResponse.json({ data: { id }, unread_count });
}
