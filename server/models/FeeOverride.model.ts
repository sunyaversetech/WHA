import mongoose, { Schema } from "mongoose";

// A special WHA fee rate for one business for a period. While it is in force
// it replaces the default rate when that business's weekly payout is worked
// out (server/lib/fees.ts, server/lib/payouts.ts). Rows are never deleted: an
// override that is stopped early keeps who stopped it and when.

const FeeOverrideSchema = new Schema(
  {
    /** Business id as a string, the same form Payout.business_id uses. */
    business_id: { type: String, required: true },
    /** The business's name when the rate was added, for lists. */
    business_name: { type: String, default: "" },
    /** The fee as a fraction of sales: 0.03 is 3%. From 0 to 0.2. */
    rate: { type: Number, required: true, min: 0, max: 0.2 },
    reason: { type: String, required: true, maxlength: 300 },
    starts_at: { type: Date, required: true },
    /** The rate stops applying from this instant; null: no end date. */
    ends_at: { type: Date, default: null },
    created_by: { type: Schema.Types.ObjectId, ref: "User", required: true },
    created_by_name: { type: String, default: "" },
    /** Set when an admin ended it early. */
    ended_at: { type: Date, default: null },
    ended_by: { type: Schema.Types.ObjectId, ref: "User", default: null },
    ended_by_name: { type: String, default: "" },
  },
  { timestamps: { createdAt: "created_at", updatedAt: "updated_at" } },
);

FeeOverrideSchema.index({ business_id: 1, starts_at: -1 });
FeeOverrideSchema.index({ ended_at: 1, ends_at: 1 });

const FeeOverride = mongoose.models.FeeOverride || mongoose.model("FeeOverride", FeeOverrideSchema);
export default FeeOverride;
