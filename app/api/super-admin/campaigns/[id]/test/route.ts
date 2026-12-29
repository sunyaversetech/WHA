import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { connectToDb } from "@/lib/db";
import Campaign from "@/server/models/Campaign.model";
import { requireSuperAdmin } from "@/server/lib/superAdminAuth";
import { recordAudit } from "@/server/lib/audit";
import { sendTest } from "@/server/lib/campaigns";

// POST: send this campaign's message to the signed-in admin's own account
// only, marked "[Test]". Nobody else gets anything and the campaign's status
// and counts don't change.
// → { data: { inbox, push_devices, email, email_problem } } (null = channel not chosen)

type Ctx = { params: Promise<{ id: string }> };

export async function POST(_req: Request, { params }: Ctx) {
  try {
    const auth = await requireSuperAdmin();
    if (!auth.ok) return auth.response;
    const { id } = await params;
    if (!mongoose.isValidObjectId(id)) return NextResponse.json({ error: "Campaign not found" }, { status: 404 });

    await connectToDb();
    const doc = await Campaign.findById(id).lean<any>();
    if (!doc) return NextResponse.json({ error: "Campaign not found" }, { status: 404 });
    const result = await sendTest(doc, auth);
    await recordAudit(auth, {
      area: "content",
      action: "campaign.test",
      target: { type: "campaign", id, label: doc.title },
      summary: `Sent a test of the campaign “${doc.title}” to their own account`,
      details: result,
    });
    return NextResponse.json({ data: result, message: "Test sent to your own account" });
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || "Internal Server Error" }, { status: 500 });
  }
}
