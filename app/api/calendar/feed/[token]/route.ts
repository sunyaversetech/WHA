import { NextRequest } from "next/server";
import { connectToDb } from "@/lib/db";
import { apiOrigin } from "@/server/lib/appLinks";
import { buildIcs, businessFeed, feedByToken, userFeed } from "@/server/lib/calendarFeed";
import logger from "@/lib/logger";

type Props = { params: Promise<{ token: string }> };

// The calendar address Google Calendar, Apple Calendar and Outlook read:
// /api/calendar/feed/<token>.ics. No sign-in: the token is the secret, and the
// owner can reset it. Calendar apps re-read it on their own schedule.
export async function GET(req: NextRequest, { params }: Props) {
  try {
    const token = (await params).token.replace(/\.ics$/i, "");
    await connectToDb();
    const feed = await feedByToken(token, req.headers.get("user-agent"));
    if (!feed) return new Response("Calendar not found", { status: 404, headers: { "Cache-Control": "no-store" } });

    const origin = apiOrigin() || new URL(req.url).origin;
    const { name, events } = feed.kind === "business" ? await businessFeed(feed.owner_id, origin) : await userFeed(feed.owner_id, origin);
    return new Response(buildIcs(name, events), {
      status: 200,
      headers: {
        "Content-Type": "text/calendar; charset=utf-8",
        "Content-Disposition": 'inline; filename="wha-calendar.ics"',
        "Cache-Control": "private, no-store",
        "X-Robots-Tag": "noindex",
      },
    });
  } catch (err) {
    logger.error({ err }, "Calendar feed failed");
    return new Response("Calendar is not available right now", { status: 500 });
  }
}
