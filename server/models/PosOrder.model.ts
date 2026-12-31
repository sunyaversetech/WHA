import mongoose, { Schema } from "mongoose";

// A sale rung up at a business's register. The business has already been
// paid (cash, or its own card terminal), so these sales are NOT part of WHA's
// weekly payouts (server/lib/payouts.ts) and must never be added to them.
//
// Amounts are whole cents. Lines, GST and the seller's details are copied in
// when the sale is made, so a receipt never changes afterwards.

export const POS_LINE_KINDS = ["service", "product", "custom", "booking"] as const;
/** external_card: the business's own terminal, only noted here. reader_card: taken on a WHA card reader (server/lib/posCard.ts). */
export const POS_METHODS = ["cash", "external_card", "reader_card"] as const;
export type PosMethod = (typeof POS_METHODS)[number];

const LineSchema = new Schema(
  {
    kind: { type: String, enum: POS_LINE_KINDS, required: true },
    /** The service, product or booking; null for a custom amount. */
    ref_id: { type: Schema.Types.ObjectId, default: null },
    name: { type: String, required: true },
    unit_cents: { type: Number, required: true, min: 0 },
    quantity: { type: Number, required: true, min: 1 },
    gst_free: { type: Boolean, default: false },
    /** After its share of the discount. */
    net_cents: { type: Number, required: true, min: 0 },
  },
  { _id: false },
);

const PaymentSchema = new Schema(
  {
    method: { type: String, enum: POS_METHODS, required: true },
    /** What this paid towards the sale (cash: after rounding, without change). */
    amount_cents: { type: Number, required: true, min: 0 },
    tendered_cents: { type: Number, default: null },
    change_cents: { type: Number, default: null },
    /** The other terminal's receipt number, if noted. */
    reference: { type: String, default: null, maxlength: 40 },
    /** reader_card only: the Stripe payment, WHA's fee, and the card details a receipt shows. */
    stripe: {
      type: new Schema({ account_id: String, payment_intent_id: String, fee_cents: Number, brand: String, last4: String, app_name: String, aid: String, auth_code: String }, { _id: false }),
      default: undefined,
    },
  },
  { _id: false },
);

const RefundSchema = new Schema(
  {
    /** From the screen, so a repeated request never refunds twice. */
    key: { type: String, required: true },
    method: { type: String, enum: POS_METHODS, required: true },
    amount_cents: { type: Number, required: true, min: 1 },
    /** Money handed over: cash rounds to 5 cents. */
    paid_out_cents: { type: Number, required: true, min: 0 },
    gst_cents: { type: Number, default: 0 },
    reason: { type: String, default: null, maxlength: 200 },
    /** reader_card only: pending until Stripe confirms it (see refundSale). */
    stripe_status: { type: String, enum: ["pending", "done"], default: undefined },
    stripe_refund_id: { type: String, default: undefined },
    /** The shift whose drawer it came out of; null when none was open. */
    shift_id: { type: Schema.Types.ObjectId, ref: "PosShift", default: null },
    /** Products put back in stock. */
    restocked: { type: [new Schema({ product_id: Schema.Types.ObjectId, quantity: Number }, { _id: false })], default: [] },
    by_id: { type: Schema.Types.ObjectId, ref: "User" },
    by_name: { type: String },
    at: { type: Date, required: true },
  },
  { _id: false },
);

const PosOrderSchema = new Schema(
  {
    business_id: { type: String, required: true },
    /** Counts up from 1 for each business. */
    number: { type: Number, required: true },
    /** From the screen, so a repeated request never makes a second sale. */
    idempotency_key: { type: String, required: true },
    status: { type: String, enum: ["paid", "partially_refunded", "refunded"], default: "paid" },
    currency: { type: String, default: "AUD" },
    lines: { type: [LineSchema], required: true },
    discount: {
      type: new Schema({ type: { type: String, enum: ["percent", "amount"] }, value: { type: Number } }, { _id: false }),
      default: undefined,
    },
    subtotal_cents: { type: Number, required: true },
    discount_cents: { type: Number, default: 0 },
    total_cents: { type: Number, required: true },
    /** Cash rounding: paid_cents - total_cents. */
    rounding_cents: { type: Number, default: 0 },
    paid_cents: { type: Number, required: true },
    gst_cents: { type: Number, default: 0 },
    payments: { type: [PaymentSchema], default: [] },
    refunds: { type: [RefundSchema], default: [] },
    refunded_cents: { type: Number, default: 0 },
    booking_id: { type: Schema.Types.ObjectId, ref: "Booking", default: null },
    /** The shift open when it was sold; null when none was. */
    shift_id: { type: Schema.Types.ObjectId, ref: "PosShift", default: null },
    customer_name: { type: String, default: null, maxlength: 80 },
    sold_by_id: { type: Schema.Types.ObjectId, ref: "User", required: true },
    sold_by_name: { type: String },
    seller: {
      type: new Schema({ name: String, abn: String, address: String, phone: String, gst_registered: Boolean }, { _id: false }),
      required: true,
    },
    receipts_sent: { type: Number, default: 0 },
  },
  { timestamps: { createdAt: "created_at", updatedAt: "updated_at" } },
);

PosOrderSchema.index({ business_id: 1, idempotency_key: 1 }, { unique: true });
PosOrderSchema.index({ business_id: 1, number: 1 }, { unique: true });
PosOrderSchema.index({ business_id: 1, created_at: -1 });
PosOrderSchema.index({ business_id: 1, "refunds.at": 1 });
PosOrderSchema.index({ business_id: 1, shift_id: 1 });
PosOrderSchema.index({ business_id: 1, "refunds.stripe_status": 1 }, { partialFilterExpression: { "refunds.stripe_status": "pending" } });
PosOrderSchema.index({ business_id: 1, "refunds.shift_id": 1 });

const PosOrder = mongoose.models.PosOrder || mongoose.model("PosOrder", PosOrderSchema);
export default PosOrder;
