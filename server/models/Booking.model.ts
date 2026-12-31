import mongoose from "mongoose";

const booking_schema = new mongoose.Schema(
  {
    // Identification
    business_id: {
      type: String, // Kept as String identifier matching your global context
      required: true,
      index: true,
    },
    user_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    service_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Service",
      required: true,
    },
    employee_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Employee",
      default: null,
    },
    idempotency_key: {
      type: String,
      default: null,
      index: true,
    },
    inventory_quantity: {
      type: Number,
      default: null,
    },

    // Timing Configuration metrics
    start_time: { type: Date, required: true },
    end_time: { type: Date, required: true },
    duration: { type: Number, required: true }, // minutes

    // Pricing & Currency
    total_price: { type: Number, required: true, min: 0 },
    currency: { type: String, default: "AUD" },
    payment_status: {
      type: String,
      // "authorized": a request's card hold, charged when the business accepts.
      enum: ["unpaid", "pending", "authorized", "paid", "partially_refunded", "refunded", "failed"],
      default: "unpaid",
    },
    payment_transaction_id: { type: String },

    // ─── ADDED STRIPE TRACEABILITY METRICS (SNAKE_CASE) ───
    stripe_session_id: {
      type: String,
      index: true,
      default: null,
    },
    payment_intent_id: {
      type: String,
      default: null,
    },

    // Booking State
    status: {
      type: String,
      enum: [
        "pending",
        "confirmed",
        "rescheduled",
        "arrived",
        "completed",
        "cancelled",
        "no_show",
        "refunded",
      ],
      default: "pending",
    },

    notes: { type: String },
    metadata: {
      type: Map,
      of: String,
    },
    is_reminder_sent: { type: Boolean, default: false },
    // Made as a request to a business that approves bookings (status "pending"
    // until it answers; expires unanswered at the start time).
    is_request: { type: Boolean, default: false },
    // Bookings a business adds itself (walk-ins, phone bookings). A client
    // without a WHA account is kept here; user_id is then a fresh id that
    // matches no account.
    source: { type: String, enum: ["online", "walk_in", "phone", "embed"], default: undefined },
    client: {
      type: new mongoose.Schema(
        { name: { type: String, maxlength: 80 }, phone: { type: String, maxlength: 30 }, email: { type: String, maxlength: 120 } },
        { _id: false },
      ),
      default: undefined,
    },
    // A new time the business offered; the customer accepts or declines it.
    proposal: {
      type: new mongoose.Schema(
        {
          start_time: { type: Date },
          end_time: { type: Date },
          employee_id: { type: mongoose.Schema.Types.ObjectId, ref: "Employee", default: null },
          note: { type: String, maxlength: 300 },
          at: { type: Date },
        },
        { _id: false },
      ),
      default: undefined,
    },
    // Paid in the app (POST /api/mobile/v1/bookings/checkout). Amounts in A$.
    payment: {
      type: new mongoose.Schema(
        {
          checkout_id: { type: mongoose.Schema.Types.ObjectId, ref: "BookingCheckout" },
          method: { type: String, enum: ["card", "venue", "free"] },
          // Price paid for in the app (after the deal, before points).
          pay_now: { type: Number, default: 0 },
          amount_paid: { type: Number, default: 0 },
          due_at_venue: { type: Number, default: 0 },
          deposit: { type: Boolean, default: false },
          promo_code: { type: String, default: null },
          promo_discount: { type: Number, default: 0 },
          points_used: { type: Number, default: 0 },
          points_entry_id: { type: String, default: null },
          refunded_amount: { type: Number, default: 0 },
          points_returned: { type: Number, default: 0 },
          refund_error: { type: String, default: null },
          // When a cancellation, decline or no-show settled the money.
          settled_at: { type: Date, default: null },
        },
        { _id: false },
      ),
      default: undefined,
    },
    // The weekly payout that paid the business for this booking.
    payout_id: { type: mongoose.Schema.Types.ObjectId, ref: "Payout", default: undefined },
    // The register sale (PosOrder) that collected what was due at the venue.
    // Kept apart from `payment`: the business already has this money, so it
    // must not count towards WHA's payouts.
    pos_order_id: { type: mongoose.Schema.Types.ObjectId, ref: "PosOrder", default: undefined },
    // Messages the business sent the customer from the app (count only).
    messages_sent: { type: Number, default: undefined },
    // Who cancelled and on what terms (bookings cancelled in the app).
    cancellation: {
      type: new mongoose.Schema(
        {
          by: { type: String, enum: ["customer", "business", "system"] },
          at: { type: Date },
          reason: { type: String, maxlength: 300 },
          late: { type: Boolean, default: false },
          fee_percent: { type: Number, default: 0 },
          fee_amount: { type: Number, default: 0 },
        },
        { _id: false },
      ),
      default: undefined,
    },
  },
  {
    timestamps: { createdAt: "created_at", updatedAt: "updated_at" },
  },
);

// Performance Optimization Indexes
booking_schema.index({ employee_id: 1, start_time: 1, end_time: 1 });
booking_schema.index({ business_id: 1, status: 1 });
booking_schema.index(
  { idempotency_key: 1, user_id: 1 },
  {
    unique: true,
    partialFilterExpression: { idempotency_key: { $ne: null } },
    name: "unique_idempotency_per_user",
  },
);

const Booking =
  mongoose.models.Booking || mongoose.model("Booking", booking_schema);
export default Booking;
