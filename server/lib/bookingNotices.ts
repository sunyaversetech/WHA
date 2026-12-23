import Booking from "@/server/models/Booking.model";
import Business from "@/server/models/Business.model";
import { Service } from "@/server/models/Service.model";
import { sendSimpleMail } from "@/lib/mail";
import User from "@/server/models/Auth.model";
import logger from "@/lib/logger";
import { notifyUser } from "./notify";
import { auTimeZone, fmtDay, fmtTime, localDate } from "./feedTime";

// What a customer hears about their booking, in the app's inbox and on their phone.

const DEFAULT_TZ = "Australia/Sydney";

/** "Skin fade with Fade Theory · Thu 3 Dec, 10:15 am" in the business's time zone. */
export async function bookingLine(booking: any): Promise<{ line: string; service: string; business: string }> {
  const [service, business]: any[] = await Promise.all([
    Service.findById(booking.service_id).select("name title").lean(),
    Business.findById(booking.business_id).select("business_name latitude longitude").lean(),
  ]);
  const tz = auTimeZone(business?.latitude, business?.longitude) ?? DEFAULT_TZ;
  const start = new Date(booking.start_time);
  const svc = service?.title || service?.name || "Your booking";
  const biz = business?.business_name || "the business";
  return { line: `${svc} with ${biz} · ${fmtDay(localDate(start, tz))}, ${fmtTime(start, tz)}`, service: svc, business: biz };
}

/** A new booking: confirmed, or a request the business has to accept. Never throws. */
export async function notifyBookingMade(bookingId: string): Promise<void> {
  try {
    const b: any = await Booking.findById(bookingId).lean();
    if (!b) return;
    const { line } = await bookingLine(b);
    const request = b.status === "pending";
    await notifyUser(String(b.user_id), {
      kind: request ? "booking_requested" : "booking_confirmed",
      title: request ? "Booking request sent" : "Booking confirmed",
      body: request ? `${line}. We'll let you know when they reply.` : line,
      href: `/booking/${b._id}`,
      related_id: String(b._id),
      dedupe_key: `booking_made:${b._id}`,
    });
  } catch (err) {
    logger.error({ err, bookingId }, "Failed to notify customer of booking");
  }
}

/** The business's answer, or a change it made. Never throws. */
export async function notifyCustomerOfChange(
  bookingId: string,
  change: "accepted" | "declined" | "moved" | "cancelled" | "expired" | "proposed" | "no_show",
  reason?: string | null,
): Promise<void> {
  try {
    const b: any = await Booking.findById(bookingId).lean();
    if (!b) return;
    const { line, business } = await bookingLine(b);
    const why = reason ? ` Reason: ${reason}.` : "";
    const proposedLine = b.proposal?.start_time ? (await bookingLine({ ...b, start_time: b.proposal.start_time })).line : line;
    const notice = {
      accepted: { kind: "booking_confirmed", title: "Booking confirmed", body: `${business} accepted your request. ${line}` },
      declined: { kind: "booking_declined", title: "Booking request declined", body: `${business} can't take this booking.${why} ${line}` },
      expired: { kind: "booking_declined", title: "Booking request expired", body: `${business} didn't reply in time, so nothing is booked. ${line}` },
      moved: { kind: "booking_moved", title: "Your booking has moved", body: `New time: ${line}.${why}` },
      cancelled: { kind: "booking_cancelled", title: "Booking cancelled", body: `${business} cancelled your booking.${why} ${line}` },
      proposed: { kind: "booking_moved", title: "New time suggested", body: `${business} asked to move your booking to ${proposedLine}. Accept or decline it in the app.${why}` },
      no_show: { kind: "booking_cancelled", title: "Marked as a no-show", body: `${business} marked you as a no-show for ${line}. Contact them if that's wrong.` },
    }[change];
    await notifyUser(String(b.user_id), { ...notice, href: `/booking/${b._id}`, related_id: String(b._id) });
    // These aren't emailed by the website's booking emails: email them here.
    if (["accepted", "declined", "expired", "proposed"].includes(change)) {
      const user: any = await User.findById(b.user_id).select("email deletedAt").lean();
      if (user?.email && !user.deletedAt) await sendSimpleMail(user.email, notice.title, `${notice.body}\n\nWHA`).catch(() => null);
    }
  } catch (err) {
    logger.error({ err, bookingId, change }, "Failed to notify customer of booking change");
  }
}

/** Emails for a booking request (the confirmed emails would say "confirmed"). Never throws. */
export async function notifyRequestByEmail(ctx: {
  userEmail: string;
  userName: string;
  businessEmail: string;
  businessName: string;
  serviceName: string;
  bookingDate: string;
  bookingTime: string;
} | null): Promise<void> {
  if (!ctx) return;
  const when = `${ctx.bookingDate} at ${ctx.bookingTime}`;
  try {
    await Promise.all([
      ctx.userEmail &&
        sendSimpleMail(
          ctx.userEmail,
          `Booking request sent: ${ctx.serviceName} with ${ctx.businessName}`,
          `Hi ${ctx.userName},\n\nYou asked ${ctx.businessName} to book ${ctx.serviceName} on ${when}. ` +
            `They approve each booking, so it isn't confirmed yet. We'll let you know when they reply.\n\nWHA`,
        ),
      ctx.businessEmail &&
        sendSimpleMail(
          ctx.businessEmail,
          `New booking request: ${ctx.serviceName} - ${ctx.userName}`,
          `${ctx.userName} asked to book ${ctx.serviceName} on ${when}. Accept or decline it in WHA.`,
        ),
    ]);
  } catch (err) {
    logger.error({ err }, "Failed to send booking request emails");
  }
}
