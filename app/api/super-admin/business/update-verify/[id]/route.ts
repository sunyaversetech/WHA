import { getServerSession } from "next-auth";
import { NextRequest, NextResponse } from "next/server";
import { connectToDb } from "@/lib/db";
import { findBusinessForAdmin, rejectBusiness, setBusinessVerified } from "@/server/lib/businessAccess";
import { notifyReviewDecision } from "@/server/lib/businessNotify";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { recordAudit } from "@/server/lib/audit";
import { sessionActor } from "@/server/lib/auditActor";

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  if (session.user.category !== "super-admin") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json();
  // The web table sends { id, verified }. A review decision may instead send
  // { id, action: "approve" | "reject", reason } (reason required to reject).
  const { id, verified, action, reason } = body;
  if (action !== undefined && action !== "approve" && action !== "reject") {
    return NextResponse.json({ error: 'action must be "approve" or "reject"' }, { status: 400 });
  }
  const reasonText = typeof reason === "string" ? reason.trim() : "";
  if (action === "reject" && (!reasonText || reasonText.length > 500)) {
    return NextResponse.json({ error: "A reason (up to 500 characters) is required to reject" }, { status: 400 });
  }

  await connectToDb();
  const business = await findBusinessForAdmin(id);

  if (!business) {
    return NextResponse.json({ error: "User not found" }, { status: 404 });
  }
  const reviewer = session.user.person_id ?? session.user.id;
  const wasLive = business.status === "live";
  // Owners of businesses created in the app hear the decision; legacy
  // businesses are toggled from the web table as before, without messages.
  const notify = !business.verification?.legacy;
  const businessName = business.business_name || "a business";
  const auditTarget = { type: "business", id: String(business._id), label: business.business_name ?? null };

  if (action === "reject") {
    await rejectBusiness(String(business._id), reasonText, reviewer);
    if (notify) await notifyReviewDecision(business, "rejected", reasonText);
    await recordAudit(sessionActor(session), {
      area: "accounts",
      action: "business.reject",
      target: auditTarget,
      summary: `Rejected ${businessName}: ${reasonText}`,
      details: { status_before: business.status ?? null, owner_told: notify },
    });
    return NextResponse.json(business);
  }
  // Verified means live; unverified goes back to review. Mirrored to a legacy account.
  const approve = action === "approve" || verified === true || verified === "true";
  await setBusinessVerified(String(business._id), approve, reviewer);
  if (approve && !wasLive && notify) await notifyReviewDecision(business, "approved");
  await recordAudit(sessionActor(session), {
    area: "accounts",
    action: approve ? "business.approve" : "business.unverify",
    target: auditTarget,
    summary: approve ? `Approved ${businessName}` : `Took ${businessName} off live and sent it back to review`,
    details: { status_before: business.status ?? null, owner_told: approve && !wasLive && notify },
  });
  return NextResponse.json(business);
}
