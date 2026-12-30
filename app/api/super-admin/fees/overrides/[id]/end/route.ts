import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { connectToDb } from "@/lib/db";
import { requireSuperAdmin } from "@/server/lib/superAdminAuth";
import { recordAudit } from "@/server/lib/audit";
import FeeOverride from "@/server/models/FeeOverride.model";
import { WHA_FEE_PERCENT } from "@/server/lib/payouts";
import { rateToPercent } from "@/server/lib/fees";

// POST: ends a special fee rate now (super admins only). The business goes
// back to the default rate from its next payout. A rate that has not started
// yet is cancelled. No body.
// → { data: { id, ended_early_at }, message }

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(_req: Request, { params }: RouteContext) {
  try {
    const auth = await requireSuperAdmin({ superOnly: true });
    if (!auth.ok) return auth.response;
    const { id } = await params;
    if (!mongoose.isValidObjectId(id)) return NextResponse.json({ error: "Special rate not found" }, { status: 404 });

    await connectToDb();
    const now = new Date();
    // Only one that has not already ended, so ending twice changes nothing.
    const ended: any = await FeeOverride.findOneAndUpdate(
      { _id: id, ended_at: null, $or: [{ ends_at: null }, { ends_at: { $gt: now } }] },
      { $set: { ended_at: now, ended_by: auth.adminId, ended_by_name: auth.name || auth.email } },
      { returnDocument: "after" },
    ).lean();
    if (!ended) {
      const exists = await FeeOverride.exists({ _id: id });
      return exists
        ? NextResponse.json({ error: "This special rate has already ended", code: "ALREADY_ENDED" }, { status: 409 })
        : NextResponse.json({ error: "Special rate not found" }, { status: 404 });
    }

    const percent = rateToPercent(ended.rate);
    await recordAudit(auth, {
      area: "money",
      action: "fee_rate.end",
      target: { type: "business", id: String(ended.business_id), label: ended.business_name || null },
      summary: `Ended the special WHA fee of ${percent}%; back to the default ${WHA_FEE_PERCENT}%`,
      details: {
        override_id: String(ended._id),
        before: { fee_percent: percent, ends_at: ended.ends_at ? new Date(ended.ends_at).toISOString() : null },
        after: { fee_percent: WHA_FEE_PERCENT, ended_at: now.toISOString() },
      },
    });
    return NextResponse.json({ data: { id: String(ended._id), ended_early_at: now.toISOString() }, message: "Special rate ended" });
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || "Internal Server Error" }, { status: 500 });
  }
}
