import mongoose, { Schema } from "mongoose";

// A Stripe card reader set up at a business's register. It lives on the
// business's own Stripe account; WHA keeps only its ids and name.

const PosReaderSchema = new Schema(
  {
    business_id: { type: String, required: true },
    stripe_account_id: { type: String, required: true },
    stripe_reader_id: { type: String, required: true },
    /** The Stripe address the reader is used at; shared by the business's readers. */
    stripe_location_id: { type: String, required: true },
    label: { type: String, required: true, maxlength: 60 },
    device_type: { type: String, default: "" },
    is_active: { type: Boolean, default: true },
  },
  { timestamps: { createdAt: "created_at", updatedAt: "updated_at" } },
);

PosReaderSchema.index({ business_id: 1, is_active: 1 });
PosReaderSchema.index({ stripe_reader_id: 1 }, { unique: true });

const PosReader = mongoose.models.PosReader || mongoose.model("PosReader", PosReaderSchema);
export default PosReader;
