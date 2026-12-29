import { NextResponse } from "next/server";
import { connectToDb } from "@/lib/db";
import { refuseUnlessCron } from "@/server/lib/cronAuth";
import { runNotificationJobs } from "@/server/lib/reminderJobs";
import { sendDueCampaigns } from "@/server/lib/campaigns";
import logger from "@/lib/logger";

// Booking and event reminders and review prompts. Call every 15 minutes with
// "Authorization: Bearer <CRON_SECRET>". Safe to repeat or overlap.

export const dynamic = "force-dynamic";

/** Time one run spends on campaigns; a longer send carries on in the next run. */
const CAMPAIGN_BUDGET_MS = 30_000;

async function run(req: Request) {
  const refused = refuseUnlessCron(req);
  if (refused) return refused;
  await connectToDb();
  const started = Date.now();
  const jobs = await runNotificationJobs();
  const failed = jobs.filter((j) => j.error);
  if (failed.length) logger.error({ failed }, "Notification jobs failed");
  // Admin campaigns that are due (server/lib/campaigns.ts). A problem here never fails the jobs above.
  let campaigns: Awaited<ReturnType<typeof sendDueCampaigns>> | { error: string } | null = null;
  try {
    campaigns = await sendDueCampaigns(CAMPAIGN_BUDGET_MS);
  } catch (err: any) {
    logger.error({ err }, "Sending due campaigns failed");
    campaigns = { error: String(err?.message ?? err).slice(0, 200) };
  }
  return NextResponse.json({ jobs, campaigns, ms: Date.now() - started }, { status: failed.length ? 500 : 200 });
}

export const GET = run;
export const POST = run;
