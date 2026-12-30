// The messages WHA sends by itself today, read from the code that sends them
// (server/lib/notify.ts, bookingNotices.ts, reminderJobs.ts, eventAlerts.ts,
// eventOrganiser.ts, points.ts, payouts.ts, businessNotify.ts, lib/mail.ts).
// A list for the console to show; changing it here changes nothing that is sent.

export type AutoMessage = {
  message: string;
  when: string;
  /** How it goes out. */
  channels: ("App notice" | "Push" | "Email")[];
  /** The person's app notification setting that turns its push off. */
  setting?: string;
};

export type AutoGroup = { to: string; note: string; items: AutoMessage[] };

const APP: AutoMessage["channels"] = ["App notice", "Push"];
const APP_EMAIL: AutoMessage["channels"] = ["App notice", "Push", "Email"];

export const AUTOMATIC_MESSAGES: AutoGroup[] = [
  {
    to: "Customers",
    note: "The app notice is always saved. The push follows the person’s own notification settings.",
    items: [
      { message: "Booking confirmed, or booking request sent", when: "When a booking is made", channels: APP_EMAIL, setting: "Booking updates" },
      { message: "Request accepted, declined or expired", when: "When the business answers a booking request, or doesn’t in time", channels: APP_EMAIL, setting: "Booking updates" },
      { message: "Booking moved, or a new time suggested", when: "When the business changes a booking", channels: APP_EMAIL, setting: "Booking updates" },
      { message: "Booking cancelled", when: "When the business cancels a booking", channels: APP_EMAIL, setting: "Booking updates" },
      { message: "Marked as a no-show", when: "When the business records a no-show", channels: APP, setting: "Booking updates" },
      { message: "Event has a new date, is cancelled, or tickets refunded", when: "When an organiser changes an event the person has tickets for", channels: APP, setting: "Booking updates" },
      { message: "Points landed", when: "When reward points become usable", channels: APP, setting: "Booking updates" },
      { message: "Booking reminder", when: "Before a booking (scheduled job, every 15 minutes)", channels: APP, setting: "Reminders" },
      { message: "Event reminder", when: "Before an event the person is going to", channels: APP, setting: "Reminders" },
      { message: "“How was your booking?” review prompt", when: "After a booking", channels: APP, setting: "Reminders" },
      { message: "Deal ending soon", when: "Within two days of a claimed, unused deal ending", channels: APP, setting: "Reminders" },
      { message: "Tickets on sale now", when: "When tickets the person asked about go on sale", channels: APP, setting: "Reminders" },
      { message: "Places available, or a spot opened up", when: "When a waitlist the person joined has room", channels: APP, setting: "Saved and followed" },
      { message: "New event from a business they follow", when: "When a followed business lists an event", channels: APP, setting: "Saved and followed" },
      { message: "Message from a business or event organiser", when: "When the business or organiser writes to the person", channels: APP, setting: "Messages" },
    ],
  },
  {
    to: "Businesses",
    note: "Saved to the business’s inbox and pushed to its team.",
    items: [
      { message: "New booking, or new booking request", when: "When a customer books", channels: APP_EMAIL },
      { message: "Customer asked to move a booking", when: "When a customer answers or asks for a new time", channels: APP },
      { message: "Deal redeemed", when: "When a deal code is scanned", channels: APP },
      { message: "Tickets sold", when: "When event tickets are bought", channels: APP },
      { message: "New review", when: "When a customer leaves a review", channels: ["App notice"] },
      { message: "Payout sent", when: "When a payout is made", channels: APP },
      { message: "Business is live, or needs changes", when: "When an admin decides a verification request", channels: APP_EMAIL },
    ],
  },
  {
    to: "Account emails",
    note: "Sent to one person about their own account. They are not marketing and have no unsubscribe link.",
    items: [
      { message: "Email verification code or link", when: "When signing up", channels: ["Email"] },
      { message: "Password reset", when: "When a person asks to reset their password", channels: ["Email"] },
      { message: "Two-step sign-in code", when: "When signing in with two-step verification on", channels: ["Email"] },
      { message: "Tickets and invoice", when: "When tickets are bought", channels: ["Email"] },
      { message: "Team invite", when: "When a business invites someone to its team", channels: ["Email"] },
    ],
  },
];
