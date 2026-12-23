import { NextResponse } from "next/server";
import { connectToDb } from "@/lib/db";
import { refuseUnlessCron } from "@/server/lib/cronAuth";
import { runNotificationJobs } from "@/server/lib/reminderJobs";
import logger from "@/lib/logger";

// Booking and event reminders and review prompts. Call every 15 minutes with
// "Authorization: Bearer <CRON_SECRET>". Safe to repeat or overlap.

export const dynamic = "force-dynamic";

async function run(req: Request) {
  const refused = refuseUnlessCron(req);
  if (refused) return refused;
  await connectToDb();
  const started = Date.now();
  const jobs = await runNotificationJobs();
  const failed = jobs.filter((j) => j.error);
  if (failed.length) logger.error({ failed }, "Notification jobs failed");
  return NextResponse.json({ jobs, ms: Date.now() - started }, { status: failed.length ? 500 : 200 });
}

export const GET = run;
export const POST = run;
