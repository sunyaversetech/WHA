import { timingSafeEqual } from "crypto";
import { NextResponse } from "next/server";

// Scheduled jobs are plain routes a scheduler calls with
// "Authorization: Bearer <CRON_SECRET>". Without CRON_SECRET set they refuse.

export function refuseUnlessCron(req: Request): NextResponse | null {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 16) {
    return NextResponse.json({ error: "Scheduled jobs are not set up (CRON_SECRET)" }, { status: 503 });
  }
  const given = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const a = Buffer.from(given);
  const b = Buffer.from(secret);
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return null;
}
