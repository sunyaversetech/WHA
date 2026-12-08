import { NextRequest } from "next/server";
import { connectToDb } from "@/lib/db";
import User from "@/server/models/Auth.model";
import BusinessMember from "@/server/models/BusinessMember.model";
import { mobileOk, mobileError } from "@/server/lib/mobileResponse";
import { refuseUnlessCanHoldBusiness, requireSignedIn } from "@/server/lib/mobileBusinessAuth";
import { findInviteFor } from "@/server/lib/businessTeam";
import { listPersonBusinesses, toBusinessSummary } from "@/server/lib/businessViews";
import { sendPushToUser } from "@/server/lib/push";

type Props = { params: Promise<{ inviteId: string }> };

/**
 * Join the business. Body { token? }: without the token from the invite email,
 * the invite must have been sent to the signed-in account's email.
 */
export async function POST(req: NextRequest, { params }: Props) {
  try {
    await connectToDb();
    const { inviteId } = await params;
    const auth = await requireSignedIn(req);
    if (!auth.ok) return auth.response;
    const person = auth.person;
    const refused = await refuseUnlessCanHoldBusiness(person, "join");
    if (refused) return refused;

    const body = await req.json().catch(() => ({}));
    const found = await findInviteFor(person, inviteId, body?.token);
    if (!found.ok) return mobileError(found.message, found.status, null, found.code);
    const { invite, business } = found;

    // One membership row per person per business: an earlier, ended one makes way.
    const earlier = await BusinessMember.findOne({ business_id: invite.business_id, user_id: person.id }).lean<any>();
    if (earlier?.status === "active") {
      await BusinessMember.updateOne({ _id: invite._id, status: "invited" }, { $set: { status: "removed", invite_token_hash: null } });
      return mobileError("You are already on this team", 409, null, "ALREADY_MEMBER");
    }
    if (earlier) await BusinessMember.deleteOne({ _id: earlier._id, status: { $ne: "active" } });

    let joined: any;
    try {
      joined = await BusinessMember.findOneAndUpdate(
        { _id: invite._id, status: "invited" },
        { $set: { status: "active", user_id: person.id, joined_at: new Date(), invite_token_hash: null } },
        { new: true },
      ).lean<any>();
    } catch (err: any) {
      if (err?.code === 11000) return mobileError("You are already on this team", 409, null, "ALREADY_MEMBER");
      throw err;
    }
    if (!joined) return mobileError("Invite not found", 404, null, "INVITE_NOT_FOUND");

    await User.updateOne({ _id: person.id, active_business_id: null }, { $set: { active_business_id: business._id } });
    // The person who sent the invite hears that it was accepted.
    if (joined.invited_by) {
      await sendPushToUser(String(joined.invited_by), {
        title: `${person.name || "Someone"} joined ${business.business_name}`,
        body: `They're on the team as ${joined.role}.`,
        data: { type: "business_member_joined", related_id: String(business._id) },
      }).catch(() => null);
    }
    return mobileOk({
      business: toBusinessSummary(business, joined.role),
      businesses: await listPersonBusinesses(person),
    });
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}
