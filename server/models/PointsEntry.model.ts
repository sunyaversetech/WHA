import mongoose, { Schema } from "mongoose";

// The reward points ledger (100 points = A$1).
//   earn   points coming in; usable from lands_at (after the booking or event)
//          status: active, or void when the booking or purchase was cancelled
//   spend  points used to pay; status: held (payment not finished), spent,
//          or released (the payment didn't happen: the points are back)
// A person's balance is what has landed minus what is held or spent.
// An admin adjustment is an ordinary entry with source_type "adjustment": an
// earn that lands straight away (points added) or a spend that is already
// spent (points removed), so the balance rules above need no special case.

const PointsEntrySchema = new Schema(
  {
    user_id: { type: Schema.Types.ObjectId, ref: "User", required: true },
    kind: { type: String, enum: ["earn", "spend"], required: true },
    pts: { type: Number, required: true, min: 1 },
    status: { type: String, enum: ["active", "void", "held", "spent", "released"], required: true },
    title: { type: String, required: true, maxlength: 140 },
    sub: { type: String, default: null, maxlength: 200 },
    // What it's for: booking, ticket, review, refund, adjustment (earn);
    // booking, ticket, adjustment (spend).
    source_type: { type: String, required: true },
    source_id: { type: String, required: true },
    lands_at: { type: Date, required: true },
    payment_intent_id: { type: String, default: null },
    landed_notified: { type: Boolean, default: false },
    // Admin adjustments only: who made it and why. Internal: the customer's
    // own history shows title and sub, never these.
    adjusted_by: { type: Schema.Types.ObjectId, ref: "User", default: undefined },
    note: { type: String, default: undefined, maxlength: 200 },
  },
  { timestamps: { createdAt: "created_at", updatedAt: "updated_at" } },
);

PointsEntrySchema.index({ user_id: 1, kind: 1, source_type: 1, source_id: 1 }, { unique: true });
PointsEntrySchema.index({ user_id: 1, created_at: -1 });
PointsEntrySchema.index({ kind: 1, status: 1, landed_notified: 1, lands_at: 1 });

const PointsEntry = mongoose.models.PointsEntry || mongoose.model("PointsEntry", PointsEntrySchema);
export default PointsEntry;
