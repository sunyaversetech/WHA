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
      enum: ["unpaid", "pending", "paid", "refunded", "failed"],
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
