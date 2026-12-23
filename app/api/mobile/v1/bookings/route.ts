import { NextRequest } from "next/server";
import mongoose from "mongoose";
import { connectToDb } from "@/lib/db";
import Booking from "@/server/models/Booking.model";
import { mobileOk, mobileError } from "@/server/lib/mobileResponse";
import { requireSignedIn } from "@/server/lib/mobileBusinessAuth";
import { DEAD_STATUSES, LIVE_STATUSES, bookingCard, lookupsFor } from "@/server/lib/bookingTerms";

// The signed-in person's bookings. Make one with POST /api/bookings/lock, then
// POST /api/bookings (both accept the app's bearer token).

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 50;

/**
 * GET ?when=upcoming|past&cursor=&limit=
 * upcoming: live bookings that haven't ended, soonest first.
 * past: ended or cancelled ones, latest first.
 */
export async function GET(req: NextRequest) {
  try {
    await connectToDb();
    const signedIn = await requireSignedIn(req);
    if (!signedIn.ok) return signedIn.response;
    const url = new URL(req.url);
    const when = url.searchParams.get("when") ?? "upcoming";
    if (when !== "upcoming" && when !== "past") {
      return mobileError('when must be "upcoming" or "past"', 400, { field: "when" }, "VALIDATION_ERROR");
    }
    const rawLimit = url.searchParams.get("limit");
    const limit = rawLimit == null ? DEFAULT_LIMIT : Number(rawLimit);
    if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT) {
      return mobileError(`limit must be 1 to ${MAX_LIMIT}`, 400, { field: "limit" }, "VALIDATION_ERROR");
    }
    const rawCursor = url.searchParams.get("cursor");
    const m = rawCursor ? /^(\d{1,15})_([a-f0-9]{24})$/.exec(rawCursor) : null;
    if (rawCursor && !m) return mobileError("cursor is not valid", 400, { field: "cursor" }, "VALIDATION_ERROR");

    const now = new Date();
    const userId = new mongoose.Types.ObjectId(signedIn.person.id);
    const upcoming = when === "upcoming";
    const filter: any = upcoming
      ? { user_id: userId, status: { $in: LIVE_STATUSES }, end_time: { $gt: now } }
      : { user_id: userId, $or: [{ status: { $in: DEAD_STATUSES.concat("completed") } }, { end_time: { $lte: now } }] };
    if (m) {
      const at = new Date(Number(m[1]));
      const id = new mongoose.Types.ObjectId(m[2]);
      const op = upcoming ? "$gt" : "$lt";
      filter.$and = [{ $or: [{ start_time: { [op]: at } }, { start_time: at, _id: { [op]: id } }] }];
    }
    const dir = upcoming ? 1 : -1;
    const rows = await Booking.find(filter).sort({ start_time: dir, _id: dir }).limit(limit + 1).lean<any[]>();
    const page = rows.slice(0, limit);
    const l = await lookupsFor(page);
    const last = page[page.length - 1];
    return mobileOk(
      { items: page.map((b) => bookingCard(b, l)) },
      { next_cursor: rows.length > limit ? `${new Date(last.start_time).getTime()}_${last._id}` : null },
    );
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}
