import { NextRequest } from "next/server";
import { connectToDb } from "@/lib/db";
import { mobileOk, mobileError } from "@/server/lib/mobileResponse";
import { OWNER_ADMIN, requireMember } from "@/server/lib/mobileBusinessAuth";
import { requestOrigin } from "@/server/lib/appLinks";
import { ensureFeed, feedLinks, removeFeed, resetFeed } from "@/server/lib/calendarFeed";

type Props = { params: Promise<{ id: string }> };

// The business's calendar address, for subscribing from Google Calendar, Apple
// Calendar or Outlook (owner or admin). It shows customer names, so it is
// private to them: POST makes a new address, DELETE turns the feed off.

async function respond(req: NextRequest, id: string, action: "get" | "reset" | "off") {
  try {
    await connectToDb();
    const access = await requireMember(req, id, { roles: OWNER_ADMIN });
    if (!access.ok) return access.response;
    if (action === "off") {
      await removeFeed("business", id);
      return mobileOk({ feed: null });
    }
    const feed =
      action === "reset" ? await resetFeed("business", id, access.person.id) : await ensureFeed("business", id, access.person.id);
    const name = `${access.business.business_name ?? "WHA"} bookings`;
    return mobileOk({ feed: feedLinks(feed, requestOrigin(req), name) });
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}

export async function GET(req: NextRequest, { params }: Props) {
  return respond(req, (await params).id, "get");
}
export async function POST(req: NextRequest, { params }: Props) {
  return respond(req, (await params).id, "reset");
}
export async function DELETE(req: NextRequest, { params }: Props) {
  return respond(req, (await params).id, "off");
}
