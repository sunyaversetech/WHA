import { NextResponse } from "next/server";
import { connectToDb } from "@/lib/db";
import { refuseUnlessCron } from "@/server/lib/cronAuth";
import { runPayouts } from "@/server/lib/payouts";
import logger from "@/lib/logger";

// Weekly payouts to businesses through Stripe Connect. Call every Monday with
// "Authorization: Bearer <CRON_SECRET>". Safe to repeat: a week paid is left
// alone; a failed one is retried. Off until PAYOUTS_START_DATE is set.

export const dynamic = "force-dynamic";
export const maxDuration = 300;

async function run(req: Request) {
  const refused = refuseUnlessCron(req);
  if (refused) return refused;
  await connectToDb();
  const result = await runPayouts();
  const failed = result.enabled ? result.results.filter((r) => r.status === "failed") : [];
  if (failed.length) logger.error({ failed }, "Some payouts failed");
  return NextResponse.json(result, { status: failed.length ? 500 : 200 });
}

export const GET = run;
export const POST = run;
