import { NextRequest } from "next/server";
import { connectToDb } from "@/lib/db";
import { mobileOk, mobileError } from "@/server/lib/mobileResponse";
import { suggestListings } from "@/server/lib/listingSearch";
import { isValidTimeZone } from "@/server/lib/feedTime";

/**
 * Suggestions while typing in Ask WHA: GET ?q=…&tz=… -> { suggestions: [{ text, kind }] },
 * up to six names of upcoming events ("event") and live businesses ("service").
 * Fewer than two characters gives none.
 */
export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;
    const q = (sp.get("q") ?? "").trim().replace(/\s+/g, " ");
    if (q.length > 80) return mobileError("Search is too long (80 characters at most)", 400, { field: "q" }, "VALIDATION_ERROR");
    if (q.length < 2) return mobileOk({ suggestions: [] });
    const tz = sp.get("tz");
    await connectToDb();
    return mobileOk({ suggestions: await suggestListings(q, new Date(), tz && isValidTimeZone(tz) ? tz : undefined) });
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}
