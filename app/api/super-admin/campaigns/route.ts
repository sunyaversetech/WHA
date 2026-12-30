import { NextRequest, NextResponse } from "next/server";
import { connectToDb } from "@/lib/db";
import Campaign, { CAMPAIGN_STATUSES } from "@/server/models/Campaign.model";
import { requireSuperAdmin } from "@/server/lib/superAdminAuth";
import { recordAudit } from "@/server/lib/audit";
import { MAX_RECIPIENTS, campaignView, checkCampaign, consentSummary } from "@/server/lib/campaigns";

// Marketing campaigns for the admin console.
// GET ?status=draft|scheduled|sending|sent|cancelled|failed&page=1&per_page=25
//   summary  { push_offers, email_opt_in, unsubscribed }: who can be reached at all
//   counts   campaigns per status (never narrowed by the filter), plus `all`
//   data     campaigns, newest first
// POST { title, message_title, message_body, link?, channels, audience, city? }
//   saves a draft. Nothing is sent until POST /[id]/send.

const MAX_PER_PAGE = 50;

export async function GET(req: NextRequest) {
  try {
    const auth = await requireSuperAdmin();
    if (!auth.ok) return auth.response;
    const q = req.nextUrl.searchParams;
    const status = q.get("status") ?? "";
    if (status && !CAMPAIGN_STATUSES.includes(status as (typeof CAMPAIGN_STATUSES)[number])) {
      return NextResponse.json({ error: `status must be one of: ${CAMPAIGN_STATUSES.join(", ")}` }, { status: 400 });
    }
    const page = Math.max(1, Math.floor(Number(q.get("page")) || 1));
    const perPage = Math.min(MAX_PER_PAGE, Math.max(1, Math.floor(Number(q.get("per_page")) || 25)));

    await connectToDb();
    const filter = status ? { status } : {};
    const [summary, byStatus, total, rows] = await Promise.all([
      consentSummary(),
      Campaign.aggregate<{ _id: string; n: number }>([{ $group: { _id: "$status", n: { $sum: 1 } } }]),
      Campaign.countDocuments(filter),
      Campaign.find(filter)
        .sort({ created_at: -1, _id: -1 })
        .skip((page - 1) * perPage)
        .limit(perPage)
        .lean<any[]>(),
    ]);
    const counts: Record<string, number> = { all: 0 };
    for (const s of CAMPAIGN_STATUSES) counts[s] = 0;
    for (const r of byStatus) {
      if (r._id in counts) counts[r._id] = r.n;
      counts.all += r.n;
    }
    return NextResponse.json({
      summary,
      counts,
      max_recipients: MAX_RECIPIENTS,
      data: rows.map(campaignView),
      page,
      per_page: perPage,
      total,
      total_pages: Math.max(1, Math.ceil(total / perPage)),
    });
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || "Internal Server Error" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const auth = await requireSuperAdmin();
    if (!auth.ok) return auth.response;
    const checked = checkCampaign(await req.json().catch(() => null));
    if (!checked.ok) return NextResponse.json({ error: checked.message, field: checked.field }, { status: 400 });

    await connectToDb();
    const doc = await Campaign.create({ ...checked.value, status: "draft", created_by: auth.adminId, created_by_name: auth.name || auth.email });
    await recordAudit(auth, {
      area: "content",
      action: "campaign.create",
      target: { type: "campaign", id: String(doc._id), label: checked.value.title },
      summary: `Saved the campaign draft “${checked.value.title}”`,
      details: { channels: checked.value.channels, audience: checked.value.audience, city: checked.value.city },
    });
    return NextResponse.json({ data: campaignView(doc.toObject()), message: "Draft saved" }, { status: 201 });
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || "Internal Server Error" }, { status: 500 });
  }
}
