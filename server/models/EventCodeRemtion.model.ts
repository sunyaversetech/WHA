import mongoose from "mongoose";
import { Schema } from "mongoose";
import "./Business.model"; // registers the "Business" ref target

export interface EventRedemptionSchema extends Document {
  event: mongoose.Types.ObjectId;
  user: mongoose.Types.ObjectId;
  business: mongoose.Types.ObjectId;
  uniqueKey: string;
  status: "pending" | "verified" | "cancelled";
  verifiedAt?: Date;
}

const EventRedemptionSchema = new Schema<EventRedemptionSchema>(
  {
    event: { type: Schema.Types.ObjectId, ref: "Event", required: true },
    user: { type: Schema.Types.ObjectId, ref: "User", required: true },
    business: { type: Schema.Types.ObjectId, ref: "Business", required: true },
    uniqueKey: { type: String, required: true, unique: true },
    // "cancelled": the organiser cancelled the registration or the event (app).
    status: { type: String, enum: ["pending", "verified", "cancelled"], default: "pending" },
    verifiedAt: { type: Date },
  },
  { timestamps: true },
);

// Enforces "one free redemption per user per event" at the database level — the
// route's own findOne-then-create check has a race window two concurrent requests
// can both pass, this index is what actually prevents a duplicate from landing.
EventRedemptionSchema.index({ event: 1, user: 1 }, { unique: true });

export const EventRedemption =
  mongoose.models.EventRedemption ||
  mongoose.model("EventRedemption", EventRedemptionSchema);
