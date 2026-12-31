import mongoose, { Schema, models, model } from "mongoose";

// A private calendar address (an .ics feed) that Google Calendar, Apple
// Calendar or Outlook can subscribe to. One per business, and one per person
// for their own bookings. The token is the only secret: anyone holding the
// address can read the feed, so it can be reset or turned off.
const CalendarFeedSchema = new Schema(
  {
    token: { type: String, required: true, unique: true },
    kind: { type: String, enum: ["business", "user"], required: true },
    // Business._id (as the string bookings carry) or User._id.
    owner_id: { type: String, required: true },
    created_by: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    last_read_at: { type: Date, default: null },
    // When each calendar app last read it (see calendarApp in calendarFeed.ts).
    read_by: { google: Date, apple: Date, outlook: Date },
  },
  { timestamps: { createdAt: "created_at", updatedAt: "updated_at" } },
);

CalendarFeedSchema.index({ kind: 1, owner_id: 1 }, { unique: true });

const CalendarFeed = models.CalendarFeed || model("CalendarFeed", CalendarFeedSchema);
export default CalendarFeed;
