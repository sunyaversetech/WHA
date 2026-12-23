import { NextRequest } from "next/server";
import { connectToDb } from "@/lib/db";
import Booking from "@/server/models/Booking.model";
import User from "@/server/models/Auth.model";
import { Service } from "@/server/models/Service.model";
import { mobileOk, mobileError } from "@/server/lib/mobileResponse";
import { requireSignedIn } from "@/server/lib/mobileBusinessAuth";
import { bookingPass, loadOwnBooking } from "@/server/lib/bookingTerms";
import { timeIsFree } from "@/server/lib/slotConflicts";
import { bookingLine } from "@/server/lib/bookingNotices";
import { notifyBusiness } from "@/server/lib/notify";

type Props = { params: Promise<{ id: string }> };

/**
 * Answer the business's suggested new time: { accept: true | false }.
 * Accepting moves the booking (a request becomes confirmed); declining keeps
 * the original time. 409 TIME_TAKEN when the new time has filled up meanwhile
 * (the suggestion is then dropped); 409 NO_PROPOSAL when there is none.
 */
export async function POST(req: NextRequest, { params }: Props) {
  try {
    await connectToDb();
    const signedIn = await requireSignedIn(req);
    if (!signedIn.ok) return signedIn.response;
    const { id } = await params;
    const body = await req.json().catch(() => null);
    if (typeof body?.accept !== "boolean") return mobileError("accept must be true or false", 400, { field: "accept" }, "VALIDATION_ERROR");

    const own = await loadOwnBooking(signedIn.person.id, id);
    if (!own) return mobileError("Booking not found", 404, null, "BOOKING_NOT_FOUND");
    const b = own.booking;
    const p = b.proposal;
    if (!p?.start_time || !["pending", "confirmed", "rescheduled"].includes(b.status)) {
      return mobileError("There's no new time to answer", 409, null, "NO_PROPOSAL");
    }
    const who: any = await User.findById(signedIn.person.id).select("name first_name").lean();
    const name = (who?.first_name || who?.name || "Your customer").split(" ")[0];
    const tell = async (title: string, bodyText: string) =>
      notifyBusiness(String(b.business_id), { kind: "customer_moved", title, body: bodyText, href: "/bookings", related_id: String(b._id) });
    const live = { _id: b._id, user_id: b.user_id, status: { $in: ["pending", "confirmed", "rescheduled"] }, "proposal.start_time": p.start_time };

    if (!body.accept) {
      const after = await Booking.findOneAndUpdate(live, { $unset: { proposal: "" } }, { returnDocument: "after" }).lean();
      if (!after) return mobileError("This booking has just changed. Refresh and try again.", 409, null, "NOT_CHANGEABLE");
      const { line } = await bookingLine(b);
      await tell(`${name} kept the original time`, `They declined the new time. Still booked: ${line}.`);
      return mobileOk({ booking: bookingPass(after, own.lookups) });
    }

    const start = new Date(p.start_time);
    if (start <= new Date()) {
      await Booking.updateOne(live, { $unset: { proposal: "" } });
      return mobileError("The suggested time has passed", 409, null, "ALREADY_STARTED");
    }
    const service: any = await Service.findById(b.service_id).lean();
    const free = service
      ? await timeIsFree({ service, start, end: new Date(p.end_time), employee_id: p.employee_id ? String(p.employee_id) : null, exclude_booking_id: b._id, quantity: b.inventory_quantity || 1 })
      : ({ ok: false, code: "TIME_TAKEN", message: "This service is no longer available" } as const);
    if (!free.ok) {
      await Booking.updateOne(live, { $unset: { proposal: "" } });
      await tell(`${name}'s new time is no longer free`, "They tried to accept it, but it filled up. Suggest another time.");
      return mobileError("That time has just been taken. Your booking stays as it was.", 409, null, "TIME_TAKEN");
    }
    const after = await Booking.findOneAndUpdate(
      live,
      {
        $set: {
          start_time: start,
          end_time: new Date(p.end_time),
          duration: Math.round((new Date(p.end_time).getTime() - start.getTime()) / 60_000),
          employee_id: free.employee_id ?? b.employee_id ?? null,
          status: b.status === "pending" ? "confirmed" : "rescheduled",
          is_reminder_sent: false,
        },
        $unset: { proposal: "" },
      },
      { returnDocument: "after" },
    ).lean();
    if (!after) return mobileError("This booking has just changed. Refresh and try again.", 409, null, "NOT_CHANGEABLE");
    const { line } = await bookingLine(after);
    await tell(`${name} accepted the new time`, line);
    return mobileOk({ booking: bookingPass(after, own.lookups) });
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}
