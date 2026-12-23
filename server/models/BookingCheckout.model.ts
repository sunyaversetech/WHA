import mongoose, { Schema } from "mongoose";

// A booking being paid for in the app: priced from a hold, with a Stripe
// PaymentIntent (none when nothing is due). POST /api/bookings with its id
// turns it into the booking. Unused ones expire: the payment is cancelled or
// refunded and held points come back (scheduled job).

const BookingCheckoutSchema = new Schema(
  {
    user_id: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    lock_id: { type: Schema.Types.ObjectId, required: true },
    service_id: { type: Schema.Types.ObjectId, ref: "Service", required: true },
    business_id: { type: String, required: true },
    start_time: { type: Date, required: true },
    method: { type: String, enum: ["card", "venue", "free"], required: true },
    total: { type: Number, required: true },
    deposit: { type: Boolean, default: false },
    pay_now: { type: Number, required: true },
    due_at_venue: { type: Number, default: 0 },
    promo: {
      type: new Schema({ code: String, redemption_id: Schema.Types.ObjectId, discount: Number }, { _id: false }),
      default: null,
    },
    points: { type: Number, default: 0 },
    points_entry_id: { type: String, default: null },
    amount_due: { type: Number, required: true },
    capture: { type: String, enum: ["automatic", "manual"], default: "automatic" },
    payment_intent_id: { type: String, default: null, index: { sparse: true } },
    status: { type: String, enum: ["open", "used", "expired"], default: "open" },
    booking_id: { type: Schema.Types.ObjectId, ref: "Booking", default: null },
    expires_at: { type: Date, required: true },
  },
  { timestamps: { createdAt: "created_at", updatedAt: "updated_at" } },
);

BookingCheckoutSchema.index({ status: 1, expires_at: 1 });

const BookingCheckout = mongoose.models.BookingCheckout || mongoose.model("BookingCheckout", BookingCheckoutSchema);
export default BookingCheckout;
