import mongoose, { Schema } from "mongoose";
import "./Business.model"; // registers the "Business" ref target

export interface IEventTicketLineItem {
  optionId: mongoose.Types.ObjectId;
  optionName: string;
  quantity: number;
  unitPrice: number;
  uniqueKeys: string[];
}

export interface IVerifiedTimestamp {
  key: string;
  verifiedAt: Date;
}

export interface IEventTicketPurchase {
  event: mongoose.Types.ObjectId;
  user: mongoose.Types.ObjectId;
  business: mongoose.Types.ObjectId;
  items: IEventTicketLineItem[];
  uniqueKeys: string[];
  verifiedKeys: string[];
  // Per-code verification timestamps — verifiedAt below is shared across the
  // whole purchase and only reflects the most recent scan/status change, so
  // it can't be used to show each ticket's own checked-in date.
  verifiedTimestamps: IVerifiedTimestamp[];
  promoCode?: string;
  invoiceNumber: string;
  ticketTotal: number;
  serviceFee: number;
  surcharge: number;
  totalAmount: number;
  paymentIntentId: string;
  status: "pending" | "verified" | "refunded";
  verifiedAt?: Date;
  refunded_at?: Date;
  points_used?: number;
  refund_amount?: number;
  refund_error?: string;
  payout_id?: mongoose.Types.ObjectId;
}

const EventTicketLineItemSchema = new Schema<IEventTicketLineItem>(
  {
    optionId: { type: Schema.Types.ObjectId, required: true },
    optionName: { type: String, required: true },
    quantity: { type: Number, required: true },
    unitPrice: { type: Number, required: true },
    uniqueKeys: { type: [String], required: true },
  },
  { _id: false },
);

const EventTicketPurchaseSchema = new Schema<IEventTicketPurchase>(
  {
    event: { type: Schema.Types.ObjectId, ref: "Event", required: true },
    user: { type: Schema.Types.ObjectId, ref: "User", required: true },
    business: { type: Schema.Types.ObjectId, ref: "Business", required: true },
    items: {
      type: [EventTicketLineItemSchema],
      required: true,
      validate: {
        validator: (items: IEventTicketLineItem[]) => items.length > 0,
        message: "At least one ticket item is required",
      },
    },
    uniqueKeys: {
      type: [String],
      required: true,
      validate: {
        validator: (keys: string[]) => keys.length > 0,
        message: "At least one unique key is required",
      },
    },
    verifiedKeys: { type: [String], default: [] },
    verifiedTimestamps: {
      type: [{ key: String, verifiedAt: Date, _id: false }],
      default: [],
    },
    promoCode: { type: String },
    invoiceNumber: { type: String, required: true, unique: true },
    ticketTotal: { type: Number, required: true },
    serviceFee: { type: Number, required: true },
    surcharge: { type: Number, required: true },
    totalAmount: { type: Number, required: true },
    paymentIntentId: { type: String, required: true, unique: true },
    // "refunded": the organiser refunded the order (app); its tickets no longer work.
    status: { type: String, enum: ["pending", "verified", "refunded"], default: "pending" },
    refunded_at: { type: Date, default: undefined },
    // Reward points that paid part of it (app checkout; 1 point = 1 cent).
    points_used: { type: Number, default: undefined },
    refund_amount: { type: Number, default: undefined },
    refund_error: { type: String, default: undefined },
    verifiedAt: { type: Date },
    // The weekly payout that paid the organiser for this sale.
    payout_id: { type: Schema.Types.ObjectId, ref: "Payout", default: undefined },
  },
  { timestamps: true },
);

export const EventTicketPurchase =
  mongoose.models.EventTicketPurchase ||
  mongoose.model("EventTicketPurchase", EventTicketPurchaseSchema);
