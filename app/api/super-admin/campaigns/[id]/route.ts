import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { connectToDb } from "@/lib/db";
import Campaign from "@/server/models/Campaign.model";
import { requireSuperAdmin } from "@/server/lib/superAdminAuth";
import { recordAudit } from "@/server/lib/audit";
import { campaignView, checkCampaign } from "@/server/lib/campaigns";

// One campaign.
// GET → { data: campaign }
// PATCH { title, message_title, message_body, link?, channels, audience, city? }
//   changes a draft (409 NOT_DRAFT once it is scheduled or sent).
// DELETE removes a draft.

type Ctx = { params: Promise<{ id: string }> };

const notFound = () => NextResponse.json({ error: "Campaign not found" }, { status: 404 });
const notDraft = () =>
  NextResponse.json({ error: "Only a draft can be changed. Cancel the schedule first to edit it.", code: "NOT_DRAFT" }, { status: 409 });

export async function GET(_req: Request, { params }: Ctx) {
  try {
    const auth = await requireSuperAdmin();
    if (!auth.ok) return auth.response;
    const { id } = await params;
    if (!mongoose.isValidObjectId(id)) return notFound();
    await connectToDb();
    const doc = await Campaign.findById(id).lean<any>();
    return doc ? NextResponse.json({ data: campaignView(doc) }) : notFound();
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || "Internal Server Error" }, { status: 500 });
  }
}

export async function PATCH(req: Request, { params }: Ctx) {
  try {
    const auth = await requireSuperAdmin();
    if (!auth.ok) return auth.response;
    const { id } = await params;
    if (!mongoose.isValidObjectId(id)) return notFound();
    const checked = checkCampaign(await req.json().catch(() => null));
    if (!checked.ok) return NextResponse.json({ error: checked.message, field: checked.field }, { status: 400 });

    await connectToDb();
    const doc = await Campaign.findOneAndUpdate({ _id: id, status: "draft" }, { $set: checked.value }, { returnDocument: "after", runValidators: true }).lean<any>();
    if (!doc) return (await Campaign.exists({ _id: id })) ? notDraft() : notFound();
    await recordAudit(auth, {
      area: "content",
      action: "campaign.update",
      target: { type: "campaign", id, label: doc.title },
      summary: `Changed the campaign draft “${doc.title}”`,
      details: { channels: doc.channels, audience: doc.audience, city: doc.city ?? null },
    });
    return NextResponse.json({ data: campaignView(doc), message: "Draft saved" });
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || "Internal Server Error" }, { status: 500 });
  }
}

export async function DELETE(_req: Request, { params }: Ctx) {
  try {
    const auth = await requireSuperAdmin();
    if (!auth.ok) return auth.response;
    const { id } = await params;
    if (!mongoose.isValidObjectId(id)) return notFound();

    await connectToDb();
    const doc = await Campaign.findOneAndDelete({ _id: id, status: "draft" }).lean<any>();
    if (!doc) return (await Campaign.exists({ _id: id })) ? notDraft() : notFound();
    await recordAudit(auth, {
      area: "content",
      action: "campaign.delete",
      target: { type: "campaign", id, label: doc.title },
      summary: `Deleted the campaign draft “${doc.title}”`,
    });
    return NextResponse.json({ data: { id }, message: "Draft deleted" });
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || "Internal Server Error" }, { status: 500 });
  }
}
