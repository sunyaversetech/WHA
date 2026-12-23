import { NextRequest } from "next/server";
import { connectToDb } from "@/lib/db";
import { mobileOk, mobileError } from "@/server/lib/mobileResponse";
import { listInbox, parseCursor, unreadCount } from "@/server/lib/notify";
import { resolveInbox } from "@/server/lib/inboxAccess";

const DEFAULT_LIMIT = 30;
const MAX_LIMIT = 50;

/**
 * GET ?business_id=&cursor=&limit= — newest first. Without business_id, the
 * signed-in person's inbox; with it, that business's (members only).
 */
export async function GET(req: NextRequest) {
  try {
    await connectToDb();
    const url = new URL(req.url);
    const inbox = await resolveInbox(req, url.searchParams.get("business_id"));
    if (!inbox.ok) return inbox.response;

    const cursor = parseCursor(url.searchParams.get("cursor"));
    if (cursor === "invalid") return mobileError("cursor is not valid", 400, { field: "cursor" }, "VALIDATION_ERROR");
    const rawLimit = url.searchParams.get("limit");
    const limit = rawLimit == null ? DEFAULT_LIMIT : Number(rawLimit);
    if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT) {
      return mobileError(`limit must be 1 to ${MAX_LIMIT}`, 400, { field: "limit" }, "VALIDATION_ERROR");
    }

    const [page, unread] = await Promise.all([listInbox(inbox.owner, cursor, limit), unreadCount(inbox.owner)]);
    return mobileOk({ items: page.items }, { next_cursor: page.next_cursor, unread_count: unread });
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}
