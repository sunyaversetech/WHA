import mongoose, { Schema } from "mongoose";

// Every change to a register product's stock, and why. The number itself is
// PosProduct.stock; this is its history.

export const STOCK_KINDS = ["sale", "refund", "received", "removed", "count"] as const;
export type StockKind = (typeof STOCK_KINDS)[number];

const PosStockMoveSchema = new Schema(
  {
    business_id: { type: String, required: true },
    product_id: { type: Schema.Types.ObjectId, ref: "PosProduct", required: true },
    /** One per change, so a repeated request never moves stock twice. */
    key: { type: String, required: true },
    kind: { type: String, enum: STOCK_KINDS, required: true },
    change: { type: Number, default: 0 },
    /** Stock after the change; null until the change has been made. */
    after: { type: Number, default: null },
    order_id: { type: Schema.Types.ObjectId, ref: "PosOrder", default: null },
    note: { type: String, default: null, maxlength: 120 },
    by_id: { type: Schema.Types.ObjectId, ref: "User" },
    by_name: { type: String },
  },
  { timestamps: { createdAt: "created_at", updatedAt: false } },
);

PosStockMoveSchema.index({ business_id: 1, key: 1 }, { unique: true });
PosStockMoveSchema.index({ product_id: 1, created_at: -1 });

const PosStockMove = mongoose.models.PosStockMove || mongoose.model("PosStockMove", PosStockMoveSchema);
export default PosStockMove;
