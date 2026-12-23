import mongoose, { Schema } from "mongoose";

// What a person asked to hear about an event (app):
//   on_sale   tell me when tickets go on sale
//   before    remind me the day before
//   waitlist  tell me when sold-out tickets (option_id; null for a
//             registration) are available again
// notified_at is set once the notice has gone out.

export const EVENT_ALERT_KINDS = ["on_sale", "before", "waitlist"] as const;
export type EventAlertKind = (typeof EVENT_ALERT_KINDS)[number];

const EventAlertSchema = new Schema(
  {
    user_id: { type: Schema.Types.ObjectId, ref: "User", required: true },
    event_id: { type: Schema.Types.ObjectId, ref: "Event", required: true },
    kind: { type: String, enum: EVENT_ALERT_KINDS, required: true },
    option_id: { type: Schema.Types.ObjectId, default: null },
    notified_at: { type: Date, default: null },
  },
  { timestamps: { createdAt: "created_at", updatedAt: false } },
);

EventAlertSchema.index({ user_id: 1, event_id: 1, kind: 1, option_id: 1 }, { unique: true });
EventAlertSchema.index({ kind: 1, notified_at: 1, event_id: 1 });

const EventAlert = mongoose.models.EventAlert || mongoose.model("EventAlert", EventAlertSchema);
export default EventAlert;
