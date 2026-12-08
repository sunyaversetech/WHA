import { NextRequest } from "next/server";
import { connectToDb } from "@/lib/db";
import User from "@/server/models/Auth.model";
import BusinessMember from "@/server/models/BusinessMember.model";
import { mobileOk, mobileError } from "@/server/lib/mobileResponse";
import { OWNER_ADMIN, requireMember } from "@/server/lib/mobileBusinessAuth";
import {
  INVITE_DAYS,
  MAX_OPEN_INVITES,
  canManage,
  checkEmployeeLink,
  deliverInvite,
  inviteToken,
  isExpired,
  listMembers,
  normalizeEmail,
  toMemberView,
} from "@/server/lib/businessTeam";

type Props = { params: Promise<{ id: string }> };

/** The team: active members, and open invites for owners and admins. Staff see no emails. */
export async function GET(req: NextRequest, { params }: Props) {
  try {
    await connectToDb();
    const { id } = await params;
    const access = await requireMember(req, id, { allowBlocked: true });
    if (!access.ok) return access.response;
    return mobileOk({ members: await listMembers(id, { id: access.person.id, role: access.role }) });
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}

/**
 * Invite someone by email: { email, role: "admin" | "staff", name?, employee_id? }.
 * Owners invite admins and staff; admins invite staff. The invitee gets an
 * email (and a push if they already use WHA) and accepts in the app.
 */
export async function POST(req: NextRequest, { params }: Props) {
  try {
    await connectToDb();
    const { id } = await params;
    const access = await requireMember(req, id, { roles: OWNER_ADMIN });
    if (!access.ok) return access.response;
    const { person, business, role: actorRole } = access;

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") return mobileError("Send a JSON body", 400, null, "INVALID_BODY");
    const email = normalizeEmail(body.email);
    if (!email) return mobileError("Enter a valid email address", 400, { field: "email" }, "INVALID_EMAIL");
    if (body.role !== "admin" && body.role !== "staff") {
      return mobileError('role must be "admin" or "staff"', 400, { field: "role" }, "INVALID_ROLE");
    }
    if (!canManage(actorRole, body.role)) {
      return mobileError("Admins can invite staff only", 403, { field: "role" }, "ROLE_NOT_ALLOWED");
    }
    let name: string | null = null;
    if (body.name !== undefined && body.name !== null) {
      if (typeof body.name !== "string" || body.name.trim().length > 80) {
        return mobileError("name must be text of up to 80 characters", 400, { field: "name" }, "INVALID_FIELD");
      }
      name = body.name.trim() || null;
    }
    if (body.employee_id !== undefined) {
      const bad = await checkEmployeeLink(id, body.employee_id);
      if (bad) return mobileError(bad.message, bad.status, bad.field ? { field: bad.field } : null, bad.code);
    }

    const account = await User.findOne({ email, deletedAt: null }).select("_id").lean<any>();
    if (account && (await BusinessMember.exists({ business_id: id, user_id: account._id, status: "active" }))) {
      return mobileError("This person is already on the team", 409, { field: "email" }, "ALREADY_MEMBER");
    }
    const open = await BusinessMember.findOne({ business_id: id, status: "invited", invite_email: email }).lean<any>();
    if (open && !isExpired(open)) {
      return mobileError("This email already has an invite", 409, { field: "email", member_id: String(open._id) }, "ALREADY_INVITED");
    }
    // An expired invite to the same email is replaced by the new one.
    if (open) await BusinessMember.updateOne({ _id: open._id, status: "invited" }, { $set: { status: "removed" } });
    const openCount = await BusinessMember.countDocuments({ business_id: id, status: "invited" });
    if (openCount >= MAX_OPEN_INVITES) {
      return mobileError(`A business can have up to ${MAX_OPEN_INVITES} open invites`, 409, null, "TOO_MANY_INVITES");
    }

    const token = inviteToken();
    let invite: any;
    try {
      invite = await BusinessMember.create({
        business_id: id,
        user_id: null,
        role: body.role,
        status: "invited",
        invite_email: email,
        invite_name: name,
        invite_token_hash: token.hash,
        invite_expires_at: new Date(Date.now() + INVITE_DAYS * 86_400_000),
        invite_sent_at: new Date(),
        invited_by: person.id,
        employee_id: body.employee_id ?? null,
      });
    } catch (err: any) {
      if (err?.code === 11000) return mobileError("This email already has an invite", 409, { field: "email" }, "ALREADY_INVITED");
      throw err;
    }
    await deliverInvite(invite.toObject(), business, person.name || "Someone", token.raw);
    return mobileOk({ member: toMemberView(invite.toObject(), null, { id: person.id, role: actorRole }) }, null, 201);
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}
