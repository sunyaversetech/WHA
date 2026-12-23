import { NextRequest } from "next/server";
import { connectToDb } from "@/lib/db";
import { mobileOk, mobileError } from "@/server/lib/mobileResponse";
import { requireSignedIn } from "@/server/lib/mobileBusinessAuth";
import { bookingPass, loadOwnBooking } from "@/server/lib/bookingTerms";

type Props = { params: Promise<{ id: string }> };

/** One of the person's bookings, as the booking pass shows it. */
export async function GET(req: NextRequest, { params }: Props) {
  try {
    await connectToDb();
    const signedIn = await requireSignedIn(req);
    if (!signedIn.ok) return signedIn.response;
    const { id } = await params;
    const own = await loadOwnBooking(signedIn.person.id, id);
    if (!own) return mobileError("Booking not found", 404, null, "BOOKING_NOT_FOUND");
    return mobileOk({ booking: bookingPass(own.booking, own.lookups) });
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}
