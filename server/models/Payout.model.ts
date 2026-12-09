import mongoose, { Schema } from "mongoose";

// A weekly payout to a business: what it covers (paid bookings that are over,
// ticket sales for past events), WHA's 5% fee, and the Stripe Connect transfer.

const PayoutItemSchema = new Schema(
  {
    type: { type: String, enum: ["booking", "ticket"], required: true },
    id: { type: Schema.Types.ObjectId, required: true },
    title: { type: String },
    gross: { type: Number, required: true },
    fee: { type: Number, required: true },
    net: { type: Number, required: true },
  },
  { _id: false },
);

const PayoutSchema = new Schema(
  {
    business_id: { type: String, required: true },
    /** The Monday (YYYY-MM-DD, Sydney) the payout is for. */
    week: { type: String, required: true },
    status: { type: String, enum: ["pending", "paid", "failed"], default: "pending" },
    gross: { type: Number, required: true },
    fee: { type: Number, required: true },
    amount: { type: Number, required: true },
    items: { type: [PayoutItemSchema], default: [] },
    stripe_account_id: { type: String, required: true },
    transfer_id: { type: String, default: null },
    error: { type: String, default: null },
    paid_at: { type: Date, default: null },
  },
  { timestamps: { createdAt: "created_at", updatedAt: "updated_at" } },
);

PayoutSchema.index({ business_id: 1, week: 1 }, { unique: true });
PayoutSchema.index({ business_id: 1, created_at: -1 });

const Payout = mongoose.models.Payout || mongoose.model("Payout", PayoutSchema);
export default Payout;
