import { NextRequest } from "next/server";
import { connectToDb } from "@/lib/db";
import { mobileOk, mobileError } from "@/server/lib/mobileResponse";
import { markRead, unreadCount } from "@/server/lib/notify";
import { resolveInbox } from "@/server/lib/inboxAccess";
import { isObjectIdString } from "@/server/lib/businessAccess";

const MAX_IDS = 100;

/** POST { ids: string[] } or { all: true }, with business_id for a business's inbox. */
export async function POST(req: NextRequest) {
  try {
    await connectToDb();
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") return mobileError("Send a JSON body", 400, null, "VALIDATION_ERROR");

    const inbox = await resolveInbox(req, body.business_id == null ? null : String(body.business_id));
    if (!inbox.ok) return inbox.response;

    let ids: string[] | "all";
    if (body.all === true) ids = "all";
    else if (Array.isArray(body.ids) && body.ids.length && body.ids.length <= MAX_IDS && body.ids.every(isObjectIdString)) ids = body.ids;
    else return mobileError(`Send all: true, or ids (1 to ${MAX_IDS} notification ids)`, 400, { field: "ids" }, "VALIDATION_ERROR");

    await markRead(inbox.owner, ids);
    return mobileOk({ unread_count: await unreadCount(inbox.owner) });
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}
