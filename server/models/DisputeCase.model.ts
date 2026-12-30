import mongoose, { Schema } from "mongoose";

// A refund a customer asked WHA to look at ("refund_request"), or a card
// chargeback Stripe told us about ("chargeback"). One case per booking or
// ticket order while it is open. Amounts are in A$.

export const DISPUTE_KINDS = ["refund_request", "chargeback"] as const;
export type DisputeKind = (typeof DISPUTE_KINDS)[number];

export const DISPUTE_STATUSES = ["open", "waiting", "resolved"] as const;
export type DisputeStatus = (typeof DISPUTE_STATUSES)[number];

export const DISPUTE_DECISIONS = ["full_refund", "partial_refund", "no_refund", "chargeback_won", "chargeback_lost"] as const;
export type DisputeDecision = (typeof DISPUTE_DECISIONS)[number];

export const DISPUTE_SUBJECTS = ["booking", "ticket"] as const;
export type DisputeSubject = (typeof DISPUTE_SUBJECTS)[number];

/** What happened to the money when an admin decided a refund. */
export const REFUND_OUTCOMES = ["refunded", "failed", "manual", "none"] as const;
export type RefundOutcome = (typeof REFUND_OUTCOMES)[number];

const MessageSchema = new Schema(
  {
    from: { type: String, enum: ["customer", "business", "admin", "system"], required: true },
    author_id: { type: String, default: null },
    author_name: { type: String, default: null, maxlength: 120 },
    // Who an admin message was written to. "internal" is a note only admins see.
    to: { type: String, enum: ["customer", "business", "internal", null], default: null },
    text: { type: String, required: true, maxlength: 2000 },
    at: { type: Date, default: Date.now },
  },
  { _id: true },
);

const DisputeCaseSchema = new Schema(
  {
    // Shown to people: "CASE-" and six characters.
    case_number: { type: String, required: true, unique: true },
    kind: { type: String, enum: DISPUTE_KINDS, required: true },
    status: { type: String, enum: DISPUTE_STATUSES, default: "open", index: true },
    // Who a "waiting" case is waiting on.
    waiting_on: { type: String, enum: ["customer", "business", null], default: null },

    // Null when a chargeback could not be matched to a WHA account.
    customer_id: { type: Schema.Types.ObjectId, ref: "User", default: null, index: true },
    // Business ids are stored as strings on bookings; same here.
    business_id: { type: String, default: null, index: true },

    // The booking or ticket order the case is about (null: an unmatched chargeback).
    subject_type: { type: String, enum: [...DISPUTE_SUBJECTS, null], default: null },
    subject_id: { type: String, default: null },

    amount: { type: Number, default: 0, min: 0 },
    // Chargebacks carry the card's currency; refund requests are always A$.
    currency: { type: String, default: "AUD" },
    reason: { type: String, default: "", maxlength: 1000 },
    messages: { type: [MessageSchema], default: [] },

    decision: { type: String, enum: [...DISPUTE_DECISIONS, null], default: null },
    decided_by: { type: Schema.Types.ObjectId, ref: "User", default: null },
    decided_by_name: { type: String, default: null },
    decided_at: { type: Date, default: null },
    // The refund the admin decided on (A$). For a part refund made in Stripe, the amount they said.
    decided_amount: { type: Number, default: null },
    // What was actually sent back (A$), when a refund went through here.
    refund_amount: { type: Number, default: null },
    refund_outcome: { type: String, enum: [...REFUND_OUTCOMES, null], default: null },
    // Why the refund was not made here, or the payment provider's error.
    refund_detail: { type: String, default: null, maxlength: 400 },
    decision_note: { type: String, default: null, maxlength: 500 },

    // Chargebacks only (from Stripe's dispute).
    stripe_dispute_id: { type: String, default: undefined },
    stripe_charge_id: { type: String, default: null },
    stripe_payment_intent_id: { type: String, default: null },
    bank_reason: { type: String, default: null },
    evidence_due_by: { type: Date, default: null },
    stripe_status: { type: String, default: null },

    resolved_at: { type: Date, default: null },
    // Set while a decision is being carried out, so two admins can't both refund.
    deciding_at: { type: Date, default: null },
    // "<subject_type>:<subject_id>" while a refund request is not resolved.
    open_key: { type: String, default: undefined },
  },
  { timestamps: { createdAt: "created_at", updatedAt: "updated_at" } },
);

DisputeCaseSchema.index({ stripe_dispute_id: 1 }, { unique: true, sparse: true });
DisputeCaseSchema.index({ status: 1, created_at: -1 });
DisputeCaseSchema.index({ subject_type: 1, subject_id: 1 });
// One refund request at a time for a booking or order: open_key is set while
// the request is not resolved and removed when it is.
DisputeCaseSchema.index({ open_key: 1 }, { unique: true, sparse: true });

const DisputeCase = mongoose.models.DisputeCase || mongoose.model("DisputeCase", DisputeCaseSchema);
export default DisputeCase;
