import mongoose, { Schema } from "mongoose";

// A person waiting for a full time of a service (a class or a booked-out
// slot) to free up. notified_at is set when we tell them a spot opened.

const SlotWaitlistSchema = new Schema(
  {
    user_id: { type: Schema.Types.ObjectId, ref: "User", required: true },
    service_id: { type: Schema.Types.ObjectId, ref: "Service", required: true },
    business_id: { type: String, required: true },
    start_time: { type: Date, required: true },
    notified_at: { type: Date, default: null },
  },
  { timestamps: { createdAt: "created_at", updatedAt: false } },
);

SlotWaitlistSchema.index({ user_id: 1, service_id: 1, start_time: 1 }, { unique: true });
SlotWaitlistSchema.index({ notified_at: 1, start_time: 1 });

const SlotWaitlist = mongoose.models.SlotWaitlist || mongoose.model("SlotWaitlist", SlotWaitlistSchema);
export default SlotWaitlist;
