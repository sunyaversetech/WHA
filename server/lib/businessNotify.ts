import User from "@/server/models/Auth.model";
import BusinessMember, { type MemberRole } from "@/server/models/BusinessMember.model";
import { sendPushToUser, type PushMessage } from "./push";
import { sendSimpleMail } from "@/lib/mail";
import logger from "@/lib/logger";
import { saveToInbox } from "./notify";

// Notifications addressed to a business reach the people in it. Push tokens
// belong to people, so a business's pushes go to its active members (owners and
// admins by default). For a legacy business the owner's id is the business id,
// so this reaches the same devices as before.

export async function businessTeamIds(
  businessId: string,
  roles: MemberRole[] = ["owner", "admin"],
): Promise<string[]> {
  const members = await BusinessMember.find({ business_id: businessId, status: "active", role: { $in: roles } })
    .select("user_id")
    .lean<{ user_id: any }[]>();
  const ids = members.map((m) => String(m.user_id));
  // A legacy business not yet migrated has no members: its account is its owner.
  return ids.length ? ids : [String(businessId)];
}

/** Best effort, never throws. */
export async function pushToBusinessTeam(
  businessId: string,
  message: PushMessage,
  roles?: MemberRole[],
): Promise<void> {
  try {
    const ids = await businessTeamIds(businessId, roles);
    await Promise.all(ids.map((id) => sendPushToUser(id, message)));
  } catch (err) {
    logger.error({ err, businessId }, "Failed to push to business team");
  }
}

/** Tell a business's owners the verification decision (push and email). Never throws. */
export async function notifyReviewDecision(
  business: { _id: any; business_name: string },
  decision: "approved" | "rejected",
  reason?: string | null,
): Promise<void> {
  try {
    const id = String(business._id);
    const title = decision === "approved" ? `${business.business_name} is live on WHA` : `${business.business_name} needs changes`;
    const body =
      decision === "approved"
        ? "Your business is verified and now visible to customers."
        : `We couldn't verify your business yet: ${reason}. Update it and request verification again.`;
    await saveToInbox({ business_id: id }, { kind: "business_review", title, body, href: "/home", related_id: id });
    await pushToBusinessTeam(id, { title, body, data: { type: "business_review", related_id: id, decision } }, ["owner"]);
    const ownerIds = await businessTeamIds(id, ["owner"]);
    const owners = await User.find({ _id: { $in: ownerIds }, deletedAt: null }).select("email").lean<{ email: string }[]>();
    await Promise.all(owners.filter((o) => o.email).map((o) => sendSimpleMail(o.email, title, body)));
  } catch (err) {
    logger.error({ err }, "Failed to send business review notification");
  }
}
