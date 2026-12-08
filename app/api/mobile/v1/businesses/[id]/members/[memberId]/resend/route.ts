import { NextRequest } from "next/server";
import { connectToDb } from "@/lib/db";
import BusinessMember from "@/server/models/BusinessMember.model";
import { mobileOk, mobileError } from "@/server/lib/mobileResponse";
import { OWNER_ADMIN, requireMember } from "@/server/lib/mobileBusinessAuth";
import { isObjectIdString } from "@/server/lib/businessAccess";
import { INVITE_DAYS, RESEND_MINUTES, canManage, deliverInvite, inviteToken, toMemberView } from "@/server/lib/businessTeam";

type Props = { params: Promise<{ id: string; memberId: string }> };

/** Send an invite again, with a new link and a fresh expiry. At most once every few minutes. */
export async function POST(req: NextRequest, { params }: Props) {
  try {
    await connectToDb();
    const { id, memberId } = await params;
    const access = await requireMember(req, id, { roles: OWNER_ADMIN });
    if (!access.ok) return access.response;
    const invite = isObjectIdString(memberId)
      ? await BusinessMember.findOne({ _id: memberId, business_id: id, status: "invited" }).lean<any>()
      : null;
    if (!invite) return mobileError("Invite not found", 404, null, "INVITE_NOT_FOUND");
    if (!canManage(access.role, invite.role)) {
      return mobileError("Your role in this business does not allow this", 403, null, "ROLE_NOT_ALLOWED");
    }
    const sentAt = new Date(invite.invite_sent_at ?? invite.createdAt).getTime();
    const wait = Math.ceil((sentAt + RESEND_MINUTES * 60_000 - Date.now()) / 1000);
    if (wait > 0) {
      return mobileError("This invite was just sent. Try again in a few minutes.", 429, { retry_after_seconds: wait }, "RESEND_TOO_SOON");
    }

    const token = inviteToken();
    const updated = await BusinessMember.findOneAndUpdate(
      { _id: memberId, status: "invited", invite_sent_at: invite.invite_sent_at ?? null },
      {
        $set: {
          invite_token_hash: token.hash,
          invite_expires_at: new Date(Date.now() + INVITE_DAYS * 86_400_000),
          invite_sent_at: new Date(),
        },
      },
      { new: true },
    ).lean<any>();
    if (!updated) return mobileError("This invite changed meanwhile; reload and try again", 409, null, "MEMBER_CHANGED");
    await deliverInvite(updated, access.business, access.person.name || "Someone", token.raw);
    return mobileOk({ member: toMemberView(updated, null, { id: access.person.id, role: access.role }) });
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}
