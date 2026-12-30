import { NextRequest, after } from "next/server";
import { connectToDb } from "@/lib/db";
import { mobileOk, mobileError } from "@/server/lib/mobileResponse";
import { getAuthUserDetailed } from "@/server/lib/getAuthUser";
import { checkAskLimit } from "@/server/lib/mobileRateLimit";
import { parseFeedQuery } from "@/server/lib/whatsOnQuery";
import { AskFiltersSchema, askWha } from "@/server/lib/askWha";
import { viewerSaved } from "@/server/lib/feedSaved";
import { logAsk } from "@/server/lib/askLog";

// Ask WHA: POST { question, lat + lng or city, tz?, radius_km?, area?, context?, filters? }.
// Sign-in optional. `context` is the `filters` of the previous answer, so a
// follow-up ("under $50", "free ones") narrows it. `filters` searches with
// exactly those filters instead of reading the question (the app sends an
// answer's filters back with one taken off). 429 RATE_LIMITED when asked too often.

export const maxDuration = 60;

export async function POST(req: NextRequest) {
  // The question being answered, for the anonymous admin log (server/lib/askLog.ts).
  let asked: { question: string; city: string | null; follow_up: boolean; started: number } | null = null;
  try {
    await connectToDb();
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") return mobileError("Send a JSON body", 400, null, "VALIDATION_ERROR");
    const question = typeof body.question === "string" ? body.question.replace(/\s+/g, " ").trim() : "";
    if (question.length < 2 || question.length > 300) {
      return mobileError("Ask a question of up to 300 characters", 400, { field: "question" }, "VALIDATION_ERROR");
    }

    const sp = new URLSearchParams();
    for (const k of ["lat", "lng", "city", "tz", "radius_km"]) if (body[k] != null) sp.set(k, String(body[k]));
    const parsed = parseFeedQuery(sp);
    if ("error" in parsed) {
      const e = parsed.error;
      return mobileError(e.message, 400, { field: e.field, ...(e.meta ?? {}) }, e.code);
    }

    let previous = null;
    if (body.context != null) {
      const ctx = AskFiltersSchema.safeParse(body.context);
      if (!ctx.success) return mobileError("context must be the filters of an earlier answer", 400, { field: "context" }, "VALIDATION_ERROR");
      previous = ctx.data;
    }
    let exact = null;
    if (body.filters != null) {
      const given = AskFiltersSchema.safeParse(body.filters);
      if (!given.success) return mobileError("filters must be the filters of an earlier answer", 400, { field: "filters" }, "VALIDATION_ERROR");
      exact = given.data;
    }
    const area =
      typeof body.area === "string" && body.area.trim() && body.area.trim().length <= 40
        ? body.area.trim()
        : parsed.query.city
          ? parsed.query.city.replace(/\b\w/g, (c) => c.toUpperCase())
          : "you";

    const auth = req.headers.get("authorization") ? await getAuthUserDetailed(req).catch(() => null) : null;
    if (!(await checkAskLimit(req, auth?.user?.id ?? null))) {
      return mobileError("You're asking a lot! Try again in a few minutes.", 429, null, "RATE_LIMITED");
    }
    // Logged once the answer has gone, without who asked. A search with exact
    // filters repeats an earlier question, so it isn't logged again.
    if (!exact) asked = { question, city: parsed.query.city, follow_up: !!previous, started: Date.now() };
    const result = await askWha(question, previous, parsed.query, area, new Date(), exact);
    if (asked) {
      const entry = { ...asked, results: result.picks.length, relaxed: result.relaxed, duration_ms: Date.now() - asked.started };
      asked = null;
      after(() => logAsk(entry));
    }
    const saved = await viewerSaved(req);
    result.picks = result.picks.map((p) => ({ ...p, card: { ...p.card, saved: saved.has(String(p.card.id)) } }));
    return mobileOk(result, { location: { city: parsed.query.city, lat: parsed.query.lat, lng: parsed.query.lng }, timezone: parsed.query.tz });
  } catch (error: any) {
    if (asked) {
      const entry = { ...asked, results: 0, duration_ms: Date.now() - asked.started, error: true };
      after(() => logAsk(entry));
    }
    return mobileError(error.message || "Internal Server Error", 500);
  }
}
