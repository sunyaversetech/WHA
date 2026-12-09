import mongoose, { Schema } from "mongoose";

// A person following a business or organiser: they hear about its new events.

const BusinessFollowSchema = new Schema(
  {
    user_id: { type: Schema.Types.ObjectId, ref: "User", required: true },
    business_id: { type: Schema.Types.ObjectId, ref: "Business", required: true, index: true },
  },
  { timestamps: { createdAt: "created_at", updatedAt: false } },
);

BusinessFollowSchema.index({ user_id: 1, business_id: 1 }, { unique: true });

const BusinessFollow = mongoose.models.BusinessFollow || mongoose.model("BusinessFollow", BusinessFollowSchema);
export default BusinessFollow;
