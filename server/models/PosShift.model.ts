import mongoose, { Schema } from "mongoose";

// A shift at a business's register: the cash drawer from the opening float to
// the count at the end. One drawer per business, so one open shift at a time.
//
// What should be in the drawer is always worked out from the sales and refunds
// that carry the shift's id (server/lib/posShifts.ts), never stored here, so a
// sale that lands just as the shift closes still shows up in it.

const MovementSchema = new Schema(
  {
    /** From the screen, so a repeated request never counts twice. */
    key: { type: String, required: true },
    type: { type: String, enum: ["in", "out"], required: true },
    amount_cents: { type: Number, required: true, min: 1 },
    reason: { type: String, required: true, maxlength: 120 },
    by_id: { type: Schema.Types.ObjectId, ref: "User" },
    by_name: { type: String },
    at: { type: Date, required: true },
  },
  { _id: false },
);

const PosShiftSchema = new Schema(
  {
    business_id: { type: String, required: true },
    status: { type: String, enum: ["open", "closed"], default: "open" },
    float_cents: { type: Number, required: true, min: 0 },
    opened_at: { type: Date, required: true },
    opened_by_id: { type: Schema.Types.ObjectId, ref: "User", required: true },
    opened_by_name: { type: String },
    movements: { type: [MovementSchema], default: [] },
    closed_at: { type: Date, default: null },
    closed_by_id: { type: Schema.Types.ObjectId, ref: "User", default: null },
    closed_by_name: { type: String, default: null },
    counted_cents: { type: Number, default: null },
    note: { type: String, default: null, maxlength: 300 },
  },
  { timestamps: { createdAt: "created_at", updatedAt: "updated_at" } },
);

PosShiftSchema.index({ business_id: 1 }, { unique: true, partialFilterExpression: { status: "open" }, name: "one_open_shift" });
PosShiftSchema.index({ business_id: 1, opened_at: -1 });

const PosShift = mongoose.models.PosShift || mongoose.model("PosShift", PosShiftSchema);
export default PosShift;
