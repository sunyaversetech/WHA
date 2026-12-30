import { NextRequest } from "next/server";
import { connectToDb } from "@/lib/db";
import { mobileOk, mobileError } from "@/server/lib/mobileResponse";
import { requireSignedIn } from "@/server/lib/mobileBusinessAuth";
import { requestOrigin } from "@/server/lib/appLinks";
import { ensureFeed, feedLinks, removeFeed, resetFeed } from "@/server/lib/calendarFeed";

// A person's own calendar address: their bookings and event tickets, for
// Google Calendar, Apple Calendar or Outlook. POST makes a new address,
// DELETE turns the feed off.

async function respond(req: NextRequest, action: "get" | "reset" | "off") {
  try {
    await connectToDb();
    const signedIn = await requireSignedIn(req);
    if (!signedIn.ok) return signedIn.response;
    const id = signedIn.person.id;
    if (action === "off") {
      await removeFeed("user", id);
      return mobileOk({ feed: null });
    }
    const feed = action === "reset" ? await resetFeed("user", id, id) : await ensureFeed("user", id, id);
    return mobileOk({ feed: feedLinks(feed, requestOrigin(req), "My WHA bookings") });
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}

export const GET = (req: NextRequest) => respond(req, "get");
export const POST = (req: NextRequest) => respond(req, "reset");
export const DELETE = (req: NextRequest) => respond(req, "off");
