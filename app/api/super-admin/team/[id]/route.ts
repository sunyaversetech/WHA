import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { connectToDb } from "@/lib/db";
import logger from "@/lib/logger";
import User from "@/server/models/Auth.model";
import { requireSuperAdmin } from "@/server/lib/superAdminAuth";
import { recordAudit } from "@/server/lib/audit";
import { ADMIN_FIELDS, ROLE_LABEL, adminView, countSupers, isAdminRole, roleOf } from "@/server/lib/adminTeam";

// One admin. Super admins only.
// PATCH  { role: "super" | "admin" } changes their role.
// DELETE removes their console access: the account becomes an ordinary
//        customer account (category "user", no admin role). Nothing is deleted.
// Neither works on yourself, and neither may leave the console without a
// super admin. Both apply straight away: the session re-reads the account type
// and role from the database on every request.

type Ctx = { params: Promise<{ id: string }> };

const invalid = (field: string, message: string, status = 400) => NextResponse.json({ error: message, field }, { status });
const notFound = () => NextResponse.json({ error: "Admin not found" }, { status: 404 });
const lastSuper = () =>
  NextResponse.json(
    { error: "This is the only super admin. Make someone else a super admin first.", code: "LAST_SUPER" },
    { status: 409 },
  );

export async function PATCH(req: Request, { params }: Ctx) {
  try {
    const auth = await requireSuperAdmin({ superOnly: true });
    if (!auth.ok) return auth.response;

    const { id } = await params;
    if (!mongoose.isValidObjectId(id)) return notFound();
    if (id === auth.adminId) return invalid("id", "You can't change your own role. Ask another super admin.", 409);

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) return invalid("body", "Send a JSON object");
    const role = (body as Record<string, unknown>).role;
    if (!isAdminRole(role)) return invalid("role", 'role must be "super" or "admin"');

    await connectToDb();
    const target = await User.findOne({ _id: id, category: "super-admin" }).select(ADMIN_FIELDS).lean<any>();
    if (!target) return notFound();
    const before = roleOf(target);
    if (before === role) {
      return NextResponse.json({ data: adminView(target, auth.adminId), message: "No change" });
    }

    const demoting = before === "super" && role === "admin";
    if (demoting && (await countSupers()) <= 1) return lastSuper();

    const updated = await User.findOneAndUpdate(
      { _id: id, category: "super-admin" },
      { $set: { admin_role: role } },
      { returnDocument: "after", runValidators: true },
    )
      .select(ADMIN_FIELDS)
      .lean<any>();
    if (!updated) return notFound();

    // Two super admins demoting each other at the same moment would each pass
    // the check above. Look again after the write and put it back if nobody
    // is left.
    if (demoting && (await countSupers()) === 0) {
      await User.updateOne({ _id: id, category: "super-admin", admin_role: "admin" }, { $set: { admin_role: "super" } });
      return lastSuper();
    }

    const label = updated.name || updated.email;
    logger.info({ admin: auth.adminId, target: id, from: before, to: role }, "Admin role changed");
    await recordAudit(auth, {
      area: "accounts",
      action: "admin.role_change",
      target: { type: "admin", id, label: updated.email ?? null },
      summary: `Changed ${label} from ${ROLE_LABEL[before]} to ${ROLE_LABEL[role]}`,
      details: { from: before, to: role },
    });
    return NextResponse.json({ data: adminView(updated, auth.adminId), message: "Role changed" });
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || "Internal Server Error" }, { status: 500 });
  }
}

export async function DELETE(_req: Request, { params }: Ctx) {
  try {
    const auth = await requireSuperAdmin({ superOnly: true });
    if (!auth.ok) return auth.response;

    const { id } = await params;
    if (!mongoose.isValidObjectId(id)) return notFound();
    if (id === auth.adminId) return invalid("id", "You can't remove your own access. Ask another super admin.", 409);

    await connectToDb();
    const target = await User.findOne({ _id: id, category: "super-admin" }).select(ADMIN_FIELDS).lean<any>();
    if (!target) return notFound();
    const before = roleOf(target);
    if (before === "super" && (await countSupers()) <= 1) return lastSuper();

    // Any reset code that was asked for while they were an admin stops working.
    const removed = await User.findOneAndUpdate(
      { _id: id, category: "super-admin" },
      { $set: { category: "user" }, $unset: { admin_role: "", resetPasswordToken: "", resetPasswordExpire: "" } },
      { returnDocument: "after" },
    )
      .select("_id")
      .lean<any>();
    if (!removed) return notFound();

    // Same check as for a role change: never leave the console with no super admin.
    if (before === "super" && (await countSupers()) === 0) {
      await User.updateOne({ _id: id, category: "user" }, { $set: { category: "super-admin", admin_role: "super" } });
      return lastSuper();
    }

    const label = target.name || target.email;
    logger.info({ admin: auth.adminId, target: id, role: before }, "Admin access removed");
    await recordAudit(auth, {
      area: "accounts",
      action: "admin.remove",
      target: { type: "admin", id, label: target.email ?? null },
      summary: `Removed console access for ${label} (was ${ROLE_LABEL[before]})`,
      details: { role: before },
    });
    return NextResponse.json({ data: { id }, message: "Access removed" });
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || "Internal Server Error" }, { status: 500 });
  }
}
