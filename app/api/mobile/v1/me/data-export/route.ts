import { NextRequest } from "next/server";
import { connectToDb } from "@/lib/db";
import { mobileOk, mobileError } from "@/server/lib/mobileResponse";
import { requireSignedIn } from "@/server/lib/mobileBusinessAuth";
import { emailDataExport } from "@/server/lib/dataExport";

/**
 * "Download my data": emails the person a JSON file of what WHA holds about
 * them. { sent: true, email }. 429 EXPORT_TOO_SOON within an hour of the last one.
 */
export async function POST(req: NextRequest) {
  try {
    await connectToDb();
    const signedIn = await requireSignedIn(req);
    if (!signedIn.ok) return signedIn.response;
    const result = await emailDataExport(signedIn.person.id);
    if (!result.ok) return mobileError(result.message, result.status, result.meta ?? null, result.code);
    return mobileOk({ sent: true, email: result.email });
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}
