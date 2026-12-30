import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { connectToDb } from "@/lib/db";
import Campaign from "@/server/models/Campaign.model";
import { requireSuperAdmin } from "@/server/lib/superAdminAuth";
import { recordAudit } from "@/server/lib/audit";
import { campaignView } from "@/server/lib/campaigns";

// POST: cancel a scheduled campaign that hasn't started sending. 409
// NOT_SCHEDULED for anything else (a send that has started can't be recalled).
// → { data: campaign }

type Ctx = { params: Promise<{ id: string }> };

export async function POST(_req: Request, { params }: Ctx) {
  try {
    const auth = await requireSuperAdmin();
    if (!auth.ok) return auth.response;
    const { id } = await params;
    if (!mongoose.isValidObjectId(id)) return NextResponse.json({ error: "Campaign not found" }, { status: 404 });

    await connectToDb();
    const doc = await Campaign.findOneAndUpdate({ _id: id, status: "scheduled" }, { $set: { status: "cancelled" } }, { returnDocument: "after" }).lean<any>();
    if (!doc) {
      if (!(await Campaign.exists({ _id: id }))) return NextResponse.json({ error: "Campaign not found" }, { status: 404 });
      return NextResponse.json({ error: "Only a scheduled campaign that hasn't started sending can be cancelled.", code: "NOT_SCHEDULED" }, { status: 409 });
    }
    await recordAudit(auth, {
      area: "content",
      action: "campaign.cancel",
      target: { type: "campaign", id, label: doc.title },
      summary: `Cancelled the scheduled campaign “${doc.title}”`,
    });
    return NextResponse.json({ data: campaignView(doc), message: "Campaign cancelled" });
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || "Internal Server Error" }, { status: 500 });
  }
}
