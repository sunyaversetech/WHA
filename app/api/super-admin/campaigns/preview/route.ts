import { NextResponse } from "next/server";
import { connectToDb } from "@/lib/db";
import { requireSuperAdmin } from "@/server/lib/superAdminAuth";
import { audienceCounts, checkAudience } from "@/server/lib/campaigns";

// POST { channels, audience, city? }: how many people a campaign would reach
// right now. Counts only, never names or addresses.
//   people     everyone it would be sent to
//   inbox      get the notice in their app inbox (null when that channel is off)
//   push       of those, have a phone registered for push
//   email      get the email (null when that channel is off)
//   limit      the most people one campaign is sent to; over_limit = people past it

export async function POST(req: Request) {
  try {
    const auth = await requireSuperAdmin();
    if (!auth.ok) return auth.response;
    const checked = checkAudience(await req.json().catch(() => null));
    if (!checked.ok) return NextResponse.json({ error: checked.message, field: checked.field }, { status: 400 });
    await connectToDb();
    return NextResponse.json({ data: await audienceCounts(checked.value) });
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || "Internal Server Error" }, { status: 500 });
  }
}
