import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { connectToDb } from "@/lib/db";
import Campaign from "@/server/models/Campaign.model";
import { requireSuperAdmin } from "@/server/lib/superAdminAuth";
import { recordAudit } from "@/server/lib/audit";
import { campaignView, checkWhen, emailProblem, runCampaign } from "@/server/lib/campaigns";

// POST { scheduled_at?: ISO time | null }
//   draft + a time   → scheduled; the scheduled job sends it when it is due
//   draft + no time  → sending starts in this request and carries on in the
//                      scheduled job if it doesn't finish here
//   sending          → carries on a send that stopped part-way (no body needed)
// A campaign that is already taken by another run is left alone, so it can't
// be sent twice.
// → { data: campaign, result: "scheduled" | "sent" | "more" | "failed" | "busy" }

export const maxDuration = 60;
const SEND_BUDGET_MS = 40_000;

type Ctx = { params: Promise<{ id: string }> };

export async function POST(req: Request, { params }: Ctx) {
  try {
    const auth = await requireSuperAdmin();
    if (!auth.ok) return auth.response;
    const { id } = await params;
    if (!mongoose.isValidObjectId(id)) return NextResponse.json({ error: "Campaign not found" }, { status: 404 });
    const body = await req.json().catch(() => null);

    await connectToDb();
    const current = await Campaign.findById(id).lean<any>();
    if (!current) return NextResponse.json({ error: "Campaign not found" }, { status: 404 });

    if (current.status === "sending") {
      const result = await runCampaign(id, SEND_BUDGET_MS);
      const doc = await Campaign.findById(id).lean<any>();
      return NextResponse.json({ data: campaignView(doc), result: result === "not_due" || result === "lost" ? "busy" : result });
    }
    if (current.status !== "draft") {
      return NextResponse.json({ error: "This campaign has already been scheduled or sent.", code: "NOT_DRAFT" }, { status: 409 });
    }

    const when = checkWhen(body?.scheduled_at);
    if (!when.ok) return NextResponse.json({ error: when.message, field: when.field }, { status: 400 });
    if (current.channels.includes("email")) {
      const problem = emailProblem();
      if (problem) return NextResponse.json({ error: problem, code: "EMAIL_NOT_READY" }, { status: 409 });
    }

    // Only one request can move a draft on.
    const scheduled = await Campaign.findOneAndUpdate(
      { _id: id, status: "draft" },
      { $set: { status: "scheduled", scheduled_at: when.at ?? new Date(), error: null } },
      { returnDocument: "after" },
    ).lean<any>();
    if (!scheduled) return NextResponse.json({ error: "This campaign has already been scheduled or sent.", code: "NOT_DRAFT" }, { status: 409 });

    await recordAudit(auth, {
      area: "content",
      action: when.at ? "campaign.schedule" : "campaign.send",
      target: { type: "campaign", id, label: scheduled.title },
      summary: when.at
        ? `Scheduled the campaign “${scheduled.title}” for ${when.at.toISOString()}`
        : `Sent the campaign “${scheduled.title}”`,
      details: { channels: scheduled.channels, audience: scheduled.audience, city: scheduled.city ?? null, scheduled_at: when.at?.toISOString() ?? null },
    });
    if (when.at) return NextResponse.json({ data: campaignView(scheduled), result: "scheduled", message: "Campaign scheduled" });

    const result = await runCampaign(id, SEND_BUDGET_MS);
    const doc = await Campaign.findById(id).lean<any>();
    return NextResponse.json({ data: campaignView(doc), result: result === "not_due" || result === "lost" ? "busy" : result });
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || "Internal Server Error" }, { status: 500 });
  }
}
