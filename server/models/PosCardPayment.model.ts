import mongoose, { Schema } from "mongoose";

// A card payment being taken on a reader (server/lib/posCard.ts). The whole
// sale is saved here before the reader asks for a card, so once the card is
// charged the sale can always be recorded, even if the register was closed.

const PosCardPaymentSchema = new Schema(
  {
    business_id: { type: String, required: true },
    stripe_account_id: { type: String, required: true },
    stripe_reader_id: { type: String, required: true },
    reader_label: { type: String, default: "" },
    /** The sale's idempotency key. */
    sale_key: { type: String, required: true },
    amount_cents: { type: Number, required: true },
    fee_cents: { type: Number, required: true },
    payment_intent_id: { type: String, default: null },
    /** refunded: the sale had already been recorded another way, so the card was refunded. */
    status: { type: String, enum: ["open", "paid", "cancelled", "refunded"], default: "open" },
    /** Set while open: holds the reader and the sale (see the indexes), then removed. */
    open: { type: Boolean, default: undefined },
    /** The PosOrder to record, priced when the payment started. */
    order_id: { type: Schema.Types.ObjectId, required: true },
    order: { type: Schema.Types.Mixed, required: true },
  },
  { timestamps: { createdAt: "created_at", updatedAt: "updated_at" }, minimize: false },
);

// One payment at a time on a reader: Stripe would quietly drop the first.
PosCardPaymentSchema.index({ stripe_reader_id: 1 }, { unique: true, partialFilterExpression: { open: true }, name: "one_open_per_reader" });
PosCardPaymentSchema.index({ business_id: 1, sale_key: 1 }, { unique: true, partialFilterExpression: { open: true }, name: "one_open_per_sale" });
PosCardPaymentSchema.index({ payment_intent_id: 1 });
PosCardPaymentSchema.index({ business_id: 1, status: 1 });

const PosCardPayment = mongoose.models.PosCardPayment || mongoose.model("PosCardPayment", PosCardPaymentSchema);
export default PosCardPayment;
