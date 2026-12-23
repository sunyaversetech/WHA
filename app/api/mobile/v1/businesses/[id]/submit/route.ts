import { NextRequest } from "next/server";
import { connectToDb } from "@/lib/db";
import Business from "@/server/models/Business.model";
import { mobileOk, mobileError } from "@/server/lib/mobileResponse";
import { OWNER_ADMIN, requireMember } from "@/server/lib/mobileBusinessAuth";
import { toBusinessDetail } from "@/server/lib/businessViews";
import { computeChecklist, latestIdentity } from "@/server/lib/businessSetup";
import { notifyVerificationRequested } from "@/server/lib/adminNotify";

type Props = { params: Promise<{ id: string }> };

/**
 * Request verification ("Request verification" in Business setup). Every
 * required checklist item must be done. Allowed from draft, or from rejected
 * to resubmit. The business goes to in_review; a super-admin approves it
 * (live) or rejects it with a reason.
 */
export async function POST(req: NextRequest, { params }: Props) {
  try {
    await connectToDb();
    const { id } = await params;
    const access = await requireMember(req, id, { roles: OWNER_ADMIN });
    if (!access.ok) return access.response;

    const checklist = computeChecklist(access.business, await latestIdentity(id));
    if (!["draft", "rejected"].includes(access.business.status)) {
      return mobileError("This business has already been submitted", 409, { status: access.business.status }, "NOT_SUBMITTABLE");
    }
    if (!checklist.can_submit) {
      return mobileError("Finish the required setup steps first", 409, { checklist }, "SETUP_INCOMPLETE");
    }
    // Guard on the status read above, so two taps cannot both submit.
    const updated = await Business.findOneAndUpdate(
      { _id: id, status: access.business.status },
      {
        $set: {
          status: "in_review",
          verified: false,
          "verification.submitted_at": new Date(),
          "verification.rejection_reason": null,
        },
      },
      { new: true },
    ).lean();
    if (!updated) return mobileError("This business has already been submitted", 409, null, "NOT_SUBMITTABLE");
    // Tell the super admins (the bell in the super-admin panel).
    await notifyVerificationRequested(updated as any, access.business.status === "rejected");
    return mobileOk({
      business: toBusinessDetail(updated, access.role),
      checklist: computeChecklist(updated, await latestIdentity(id)),
    });
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}
