import { NextRequest } from "next/server";
import { connectToDb } from "@/lib/db";
import User from "@/server/models/Auth.model";
import BusinessMember from "@/server/models/BusinessMember.model";
import { mobileOk, mobileError } from "@/server/lib/mobileResponse";
import { OWNER_ADMIN, requireMember } from "@/server/lib/mobileBusinessAuth";
import { isObjectIdString } from "@/server/lib/businessAccess";
import { canManage, checkEmployeeLink, toMemberView } from "@/server/lib/businessTeam";

type Props = { params: Promise<{ id: string; memberId: string }> };

async function findMember(businessId: string, memberId: string) {
  if (!isObjectIdString(memberId)) return null;
  return BusinessMember.findOne({ _id: memberId, business_id: businessId, status: { $in: ["active", "invited"] } }).lean<any>();
}

const memberNotFound = () => mobileError("Member not found", 404, null, "MEMBER_NOT_FOUND");
const ownerProtected = () => mobileError("Owners can't be changed or removed here", 403, null, "OWNER_PROTECTED");

/**
 * Change a member's role or linked team profile: { role?: "admin" | "staff",
 * employee_id?: string | null }. Owners manage admins and staff; admins manage
 * staff. Works on open invites too.
 */
export async function PATCH(req: NextRequest, { params }: Props) {
  try {
    await connectToDb();
    const { id, memberId } = await params;
    const access = await requireMember(req, id, { roles: OWNER_ADMIN });
    if (!access.ok) return access.response;
    const target = await findMember(id, memberId);
    if (!target) return memberNotFound();
    if (target.role === "owner") return ownerProtected();
    if (!canManage(access.role, target.role)) {
      return mobileError("Your role in this business does not allow this", 403, null, "ROLE_NOT_ALLOWED");
    }

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") return mobileError("Send a JSON body", 400, null, "INVALID_BODY");
    const unknown = Object.keys(body).filter((k) => k !== "role" && k !== "employee_id");
    if (unknown.length) return mobileError(`Unknown field: ${unknown[0]}`, 400, { field: unknown[0] }, "UNKNOWN_FIELD");
    const set: Record<string, unknown> = {};
    if (body.role !== undefined) {
      if (body.role !== "admin" && body.role !== "staff") {
        return mobileError('role must be "admin" or "staff"', 400, { field: "role" }, "INVALID_ROLE");
      }
      if (!canManage(access.role, body.role)) {
        return mobileError("Admins can't make someone an admin", 403, { field: "role" }, "ROLE_NOT_ALLOWED");
      }
      set.role = body.role;
    }
    if (body.employee_id !== undefined) {
      const bad = await checkEmployeeLink(id, body.employee_id, memberId);
      if (bad) return mobileError(bad.message, bad.status, bad.field ? { field: bad.field } : null, bad.code);
      set.employee_id = body.employee_id;
    }
    if (!Object.keys(set).length) return mobileError("Nothing to update", 400, null, "NOTHING_TO_UPDATE");

    const updated = await BusinessMember.findOneAndUpdate(
      { _id: memberId, business_id: id, status: target.status, role: target.role },
      { $set: set },
      { new: true },
    ).lean<any>();
    if (!updated) return mobileError("This member changed meanwhile; reload and try again", 409, null, "MEMBER_CHANGED");
    const person = updated.user_id ? await User.findById(updated.user_id).select("name email image").lean() : null;
    return mobileOk({ member: toMemberView(updated, person, { id: access.person.id, role: access.role }) });
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}

/**
 * Remove a member or cancel an invite. Owners remove admins and staff; admins
 * remove staff; anyone but an owner may leave (their own membership).
 */
export async function DELETE(req: NextRequest, { params }: Props) {
  try {
    await connectToDb();
    const { id, memberId } = await params;
    const access = await requireMember(req, id, { allowBlocked: true });
    if (!access.ok) return access.response;
    const target = await findMember(id, memberId);
    if (!target) return memberNotFound();
    if (target.role === "owner") return ownerProtected();
    const leaving = !!target.user_id && String(target.user_id) === access.person.id;
    if (!leaving && !canManage(access.role, target.role)) {
      return mobileError("Your role in this business does not allow this", 403, null, "ROLE_NOT_ALLOWED");
    }

    const removed = await BusinessMember.findOneAndUpdate(
      { _id: memberId, business_id: id, status: target.status },
      { $set: { status: "removed", invite_token_hash: null } },
      { new: true },
    ).lean<any>();
    if (!removed) return memberNotFound();
    if (removed.user_id) {
      await User.updateOne({ _id: removed.user_id, active_business_id: id }, { $set: { active_business_id: null } });
    }
    return mobileOk({ removed: true });
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}
