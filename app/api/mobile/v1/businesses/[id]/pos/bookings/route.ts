import { NextRequest } from "next/server";
import { connectToDb } from "@/lib/db";
import { mobileError, mobileOk } from "@/server/lib/mobileResponse";
import mongoose from "mongoose";
import { requireMember } from "@/server/lib/mobileBusinessAuth";
import { posBookings } from "@/server/lib/pos";

type Props = { params: Promise<{ id: string }> };

/** Today's bookings with something left to pay, or ?booking_id= for one of any day. Any member. */
export async function GET(req: NextRequest, { params }: Props) {
  try {
    await connectToDb();
    const access = await requireMember(req, (await params).id);
    if (!access.ok) return access.response;
    const bookingId = new URL(req.url).searchParams.get("booking_id");
    if (bookingId && !mongoose.isValidObjectId(bookingId)) return mobileError("booking_id is not valid", 400, { field: "booking_id" }, "VALIDATION_ERROR");
    return mobileOk({ items: await posBookings(access.business, bookingId) });
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}
