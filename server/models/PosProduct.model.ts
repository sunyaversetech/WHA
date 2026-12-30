import mongoose, { Schema } from "mongoose";

// A retail item a business sells at its register (/dashboard/pos). Services
// are sold from the Service collection and are not copied here. Prices are in
// cents and include GST. Removing a product hides it; past sales keep their
// own copy of the name and price.

const PosProductSchema = new Schema(
  {
    business_id: { type: String, required: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    category: { type: String, trim: true, maxlength: 40, default: "" },
    price_cents: { type: Number, required: true, min: 0 },
    /** No GST on this item (e.g. basic food), whether or not the business is registered. */
    gst_free: { type: Boolean, default: false },
    /** How many are on hand; null when not tracked. Changed only through server/lib/posStock.ts. */
    stock: { type: Number, default: null },
    /** Warn at this many or fewer. */
    low_stock_at: { type: Number, default: null },
    is_active: { type: Boolean, default: true },
  },
  { timestamps: { createdAt: "created_at", updatedAt: "updated_at" } },
);

PosProductSchema.index({ business_id: 1, is_active: 1, name: 1 });

const PosProduct = mongoose.models.PosProduct || mongoose.model("PosProduct", PosProductSchema);
export default PosProduct;
