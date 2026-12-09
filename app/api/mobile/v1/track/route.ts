import { NextRequest } from "next/server";
import { createHash } from "crypto";
import mongoose from "mongoose";
import { connectToDb } from "@/lib/db";
import Business from "@/server/models/Business.model";
import BusinessMember from "@/server/models/BusinessMember.model";
import BusinessStat, { StatSeen } from "@/server/models/BusinessStat.model";
import { mobileOk, mobileError } from "@/server/lib/mobileResponse";
import { getAuthUserDetailed } from "@/server/lib/getAuthUser";
import { getClientIp } from "@/server/lib/mobileRateLimit";
import { localDate } from "@/server/lib/feedTime";

// Page activity for a business's reports: POST { business_id, event, source? }.
// Sign-in is optional. Each person (account, or network and device when signed
// out) counts once per day per kind; the business's own team doesn't count.

const EVENTS = ["view", "website", "call", "directions", "book_tap"] as const;
const SOURCES = ["explore", "ask", "deals", "search", "saved", "link", "other"] as const;

export async function POST(req: NextRequest) {
  try {
    await connectToDb();
    const body = await req.json().catch(() => null);
    const businessId = body?.business_id;
    if (typeof businessId !== "string" || !mongoose.isValidObjectId(businessId)) {
      return mobileError("business_id is required", 400, { field: "business_id" }, "VALIDATION_ERROR");
    }
    if (!EVENTS.includes(body?.event)) return mobileError(`event must be one of ${EVENTS.join(", ")}`, 400, { field: "event" }, "VALIDATION_ERROR");
    const source = body?.source == null ? "other" : body.source;
    if (!SOURCES.includes(source)) return mobileError(`source must be one of ${SOURCES.join(", ")}`, 400, { field: "source" }, "VALIDATION_ERROR");
    if (!(await Business.exists({ _id: businessId }))) return mobileError("Business not found", 404, null, "BUSINESS_NOT_FOUND");

    // A bad token just counts as signed out.
    const auth = req.headers.get("authorization") ? await getAuthUserDetailed(req).catch(() => null) : null;
    const personId = auth?.user?.id ?? null;
    if (personId && (await BusinessMember.exists({ business_id: businessId, user_id: personId, status: "active" }))) {
      return mobileOk({ counted: false });
    }
    const now = new Date();
    const date = localDate(now, "Australia/Sydney");
    const who = personId ?? createHash("sha256").update(`${getClientIp(req)}|${req.headers.get("user-agent") ?? ""}`).digest("hex").slice(0, 32);
    const seenKey = createHash("sha256").update(`${who}|${businessId}|${body.event}|${date}`).digest("hex");
    try {
      await StatSeen.create({ _id: seenKey });
    } catch (err: any) {
      if (err?.code === 11000) return mobileOk({ counted: false });
      throw err;
    }
    const hour = Number(new Intl.DateTimeFormat("en-AU", { timeZone: "Australia/Sydney", hour: "numeric", hourCycle: "h23" }).format(now));
    const inc: Record<string, number> = { [`c.${body.event}`]: 1 };
    if (body.event === "view") {
      inc[`src.${source}`] = 1;
      inc[`h.${hour}`] = 1;
    }
    await BusinessStat.updateOne({ business_id: businessId, date }, { $inc: inc }, { upsert: true });
    return mobileOk({ counted: true });
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}
