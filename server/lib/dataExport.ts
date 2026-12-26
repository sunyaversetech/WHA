import { MailtrapClient } from "mailtrap";
import User from "@/server/models/Auth.model";
import Booking from "@/server/models/Booking.model";
import BusinessFollow from "@/server/models/BusinessFollow.model";
import EventAlert from "@/server/models/EventAlert.model";
import Favorite from "@/server/models/Favroite.model";
import PointsEntry from "@/server/models/PointsEntry.model";
import SlotWaitlist from "@/server/models/SlotWaitlist.model";
import Passkey from "@/server/models/Passkey.model";
import { EventRedemption } from "@/server/models/EventCodeRemtion.model";
import { EventTicketPurchase } from "@/server/models/EventTicketPurchase.model";
import { Redemption } from "@/server/models/CouponCodeRedemtion.model";
import { Review } from "@/server/models/Review.model";

// "Download my data" in the app: everything WHA holds about the person, as one
// JSON file emailed to the address on the account. Emailing it (not returning
// it) means a borrowed, unlocked phone can't walk off with the file.

const EXPORT_EVERY_MS = 60 * 60 * 1000;
const NAMES = "name business_name title";
// Ids that only mean something to WHA and its payment provider.
const INTERNAL =
  "-__v -idempotency_key -payment_transaction_id -stripe_session_id -payment_intent_id -paymentIntentId -payout_id -is_reminder_sent -landed_notified -endingNoticeSent -refund_error";

export type ExportResult =
  | { ok: true; email: string }
  | { ok: false; status: number; code: string; message: string; meta?: Record<string, unknown> };

async function collect(userId: string) {
  const account: any = await User.findById(userId)
    .select(
      "name first_name last_name email phone_number image city_name location community category provider marketing_opt_in notification_prefs two_step_enabled emailVerified createdAt updatedAt",
    )
    .lean();
  if (!account) return null;
  const [bookings, tickets, registrations, reviews, saved, following, deals, points, alerts, waitlists, passkeys] =
    await Promise.all([
      Booking.find({ user_id: userId }).select(INTERNAL).populate("business_id", NAMES).populate("service_id", NAMES).lean(),
      EventTicketPurchase.find({ user: userId }).select(INTERNAL).populate("event", NAMES).lean(),
      EventRedemption.find({ user: userId }).select(INTERNAL).populate("event", NAMES).lean(),
      Review.find({ user: userId }).select(INTERNAL).populate("business_id", NAMES).lean(),
      Favorite.find({ user_id: userId }).select(INTERNAL).lean(),
      BusinessFollow.find({ user_id: userId }).select(INTERNAL).populate("business_id", NAMES).lean(),
      Redemption.find({ user: userId }).select(`${INTERNAL} -verifiedBy`).populate("deal", NAMES).lean(),
      PointsEntry.find({ user_id: userId }).select(INTERNAL).lean(),
      EventAlert.find({ user_id: userId }).select(INTERNAL).lean(),
      SlotWaitlist.find({ user_id: userId }).select(INTERNAL).lean(),
      Passkey.find({ user_id: userId }).select("name created_at last_used_at -_id").lean(),
    ]);
  return {
    exported_at: new Date().toISOString(),
    about:
      "Everything What's Happening Australia holds about your account. Card details are held by our payment provider (Stripe) and are not stored by WHA.",
    account,
    bookings,
    event_tickets: tickets,
    event_registrations: registrations,
    reviews,
    saved,
    following,
    deals: deals,
    points,
    event_alerts: alerts,
    waitlists,
    passkeys,
  };
}

/** Build the person's data file and email it to them. One an hour. */
export async function emailDataExport(userId: string): Promise<ExportResult> {
  const user: any = await User.findById(userId).select("email provider data_export_at").lean();
  if (!user) return { ok: false, status: 401, code: "ACCOUNT_NOT_FOUND", message: "Account not found" };
  if (user.provider === "guest") {
    return { ok: false, status: 403, code: "GUEST_ACCOUNT", message: "Create an account to download your data" };
  }
  const last = user.data_export_at ? new Date(user.data_export_at).getTime() : 0;
  const wait = last + EXPORT_EVERY_MS - Date.now();
  if (wait > 0) {
    const minutes = Math.ceil(wait / 60000);
    return {
      ok: false,
      status: 429,
      code: "EXPORT_TOO_SOON",
      message: `We emailed your data a little while ago. You can ask again in ${minutes} minute${minutes === 1 ? "" : "s"}.`,
      meta: { retry_in_minutes: minutes },
    };
  }
  const data = await collect(userId);
  if (!data) return { ok: false, status: 401, code: "ACCOUNT_NOT_FOUND", message: "Account not found" };

  const file = Buffer.from(JSON.stringify(data, null, 2), "utf8");
  const day = new Date().toISOString().slice(0, 10);
  try {
    const client = new MailtrapClient({ token: process.env.MAIL_TOKEN! });
    await client.send({
      from: { email: "no-reply@whaustralia.com", name: "Whats Happening Australia" },
      to: [{ email: user.email }],
      subject: "Your WHA data",
      category: "Data export",
      text: "Attached is a copy of the data What's Happening Australia holds about your account, as a JSON file. You asked for it from the app (Settings, Privacy & security). If this wasn't you, change your password.",
      attachments: [
        { filename: `wha-data-${day}.json`, content: file.toString("base64"), type: "application/json", disposition: "attachment" },
      ],
    });
  } catch (error) {
    console.error("Data export email failed:", error);
    return { ok: false, status: 502, code: "EMAIL_FAILED", message: "We couldn’t email your data. Try again in a moment." };
  }
  await User.updateOne({ _id: userId }, { $set: { data_export_at: new Date() } });
  return { ok: true, email: user.email };
}
