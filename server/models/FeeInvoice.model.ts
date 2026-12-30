import mongoose, { Schema } from "mongoose";

// A monthly invoice from WHA to one business for the WHA fees taken from that
// business's paid payouts in one calendar month (Australia/Sydney). Made by
// server/lib/feeInvoices.ts. Everything an invoice shows is copied onto it
// when it is issued, so later changes to the company details, the business
// or its payouts never change an invoice that was already issued.

const PartySchema = new Schema(
  {
    name: { type: String, default: "" },
    abn: { type: String, default: "" },
    address: { type: String, default: "" },
    email: { type: String, default: "" },
  },
  { _id: false },
);

const LineSchema = new Schema(
  {
    payout_id: { type: Schema.Types.ObjectId, required: true },
    /** The Monday (YYYY-MM-DD) the payout was for. */
    week: { type: String, required: true },
    paid_at: { type: Date, required: true },
    /** Sales the payout covered. */
    gross: { type: Number, required: true },
    /** The WHA fee taken from that payout (GST included when registered). */
    fee: { type: Number, required: true },
  },
  { _id: false },
);

const FeeInvoiceSchema = new Schema(
  {
    /** e.g. WHA-INV-2026-000123. */
    number: { type: String, required: true, unique: true },
    business_id: { type: String, required: true },
    /** The calendar month invoiced, YYYY-MM (Sydney). */
    month: { type: String, required: true },
    period_start: { type: Date, required: true },
    /** The instant the month ended (the start of the next month). */
    period_end: { type: Date, required: true },
    /** Whether WHA was registered for GST when this was issued: a "Tax invoice" when true. */
    gst_registered: { type: Boolean, required: true },
    supplier: { type: PartySchema, required: true },
    recipient: { type: PartySchema, required: true },
    lines: { type: [LineSchema], default: [] },
    payout_ids: { type: [Schema.Types.ObjectId], default: [] },
    /** Sales covered by the payouts on this invoice. */
    gross_total: { type: Number, required: true },
    /** Total WHA fees (GST included when registered). */
    fee_total: { type: Number, required: true },
    /** fee_total ÷ 11 when registered for GST, else 0. */
    gst_included: { type: Number, required: true },
    issued_by: { type: Schema.Types.ObjectId, ref: "User", required: true },
    issued_by_name: { type: String, default: "" },
    issued_at: { type: Date, required: true },
  },
  { timestamps: { createdAt: "created_at", updatedAt: "updated_at" } },
);

// One invoice per business per month.
FeeInvoiceSchema.index({ business_id: 1, month: 1 }, { unique: true });
FeeInvoiceSchema.index({ month: 1, number: 1 });

const FeeInvoice = mongoose.models.FeeInvoice || mongoose.model("FeeInvoice", FeeInvoiceSchema);
export default FeeInvoice;
