import { NextRequest } from "next/server";
import { connectToDb } from "@/lib/db";
import { mobileOk, mobileError } from "@/server/lib/mobileResponse";
import { requireSignedIn } from "@/server/lib/mobileBusinessAuth";
import { POINT_VALUE_AUD, pointsHistory, pointsSummary } from "@/server/lib/points";

/** Reward points: balance (usable now), pending (lands after a booking or event), and the history. */
export async function GET(req: NextRequest) {
  try {
    await connectToDb();
    const signedIn = await requireSignedIn(req);
    if (!signedIn.ok) return signedIn.response;
    const userId = signedIn.person.id;
    const [summary, history] = await Promise.all([pointsSummary(userId), pointsHistory(userId)]);
    return mobileOk({
      balance: summary.balance,
      pending: summary.pending,
      balance_value: Math.round(summary.balance * POINT_VALUE_AUD * 100) / 100,
      history,
    });
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}
