import mongoose from "mongoose";
import { Schema } from "mongoose";
import "./Business.model"; // registers the "Business" ref target

export interface IRedemption extends Document {
  deal: mongoose.Types.ObjectId;
  user: mongoose.Types.ObjectId;
  business: mongoose.Types.ObjectId;
  uniqueKeys: string[];
  status: "pending" | "verified";
  verifiedAt?: Date;
  paymentIntentId?: string;
  verifiedBy?: mongoose.Types.ObjectId;
  endingNoticeSent?: boolean;
}

const RedemptionSchema = new Schema<IRedemption>(
  {
    deal: { type: Schema.Types.ObjectId, ref: "Deal", required: true },
    user: { type: Schema.Types.ObjectId, ref: "User", required: true },
    business: { type: Schema.Types.ObjectId, ref: "Business", required: true },
    uniqueKeys: {
      type: [String],
      required: true,
      validate: {
        validator: (keys: string[]) => keys.length > 0,
        message: "At least one unique key is required",
      },
    },
    status: { type: String, enum: ["pending", "verified"], default: "pending" },
    verifiedAt: { type: Date },
    // Was previously passed to Redemption.create() but never declared on the
    // schema, so Mongoose's default strict mode silently dropped it — every paid
    // redemption's paymentIntentId was lost, making replay-protection impossible.
    paymentIntentId: { type: String, index: true },
    // Who scanned it in the app (the website's check doesn't record this).
    verifiedBy: { type: Schema.Types.ObjectId, ref: "User", default: undefined },
    // "Deal ending soon" was sent for this claim.
    endingNoticeSent: { type: Boolean, default: undefined },
  },
  { timestamps: true },
);

export const Redemption =
  mongoose.models.Redemption || mongoose.model("Redemption", RedemptionSchema);
