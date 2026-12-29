import mongoose, { Schema } from "mongoose";

// A help request from the website or the app, and the conversation on it.
// The name and email are always stored on the ticket, so a request from
// someone who is not signed in works the same way as one from an account.

export const TICKET_CATEGORIES = ["booking", "payment", "account", "business_listing", "other"] as const;
export type TicketCategory = (typeof TICKET_CATEGORIES)[number];

export const TICKET_PRIORITIES = ["low", "normal", "high"] as const;
export type TicketPriority = (typeof TICKET_PRIORITIES)[number];

// open: waiting on WHA. waiting: waiting on the person. solved: closed.
export const TICKET_STATUSES = ["open", "waiting", "solved"] as const;
export type TicketStatus = (typeof TICKET_STATUSES)[number];

export const TICKET_RELATED_TYPES = ["booking", "ticket_order", "business", "event"] as const;
export type TicketRelatedType = (typeof TICKET_RELATED_TYPES)[number];

export const TICKET_SUBJECT_MAX = 140;
export const TICKET_TEXT_MAX = 4000;
export const TICKET_NAME_MAX = 80;
export const TICKET_EMAIL_MAX = 254;
/** A conversation stops taking new messages at this many. */
export const TICKET_MESSAGES_MAX = 200;

const MessageSchema = new Schema(
  {
    from: { type: String, enum: ["customer", "admin"], required: true },
    /** The account that wrote it. Null for someone who was not signed in. */
    author_id: { type: Schema.Types.ObjectId, default: null },
    author_name: { type: String, default: "", maxlength: TICKET_NAME_MAX },
    text: { type: String, required: true, maxlength: TICKET_TEXT_MAX },
    at: { type: Date, required: true },
  },
  { _id: true },
);

const SupportTicketSchema = new Schema(
  {
    /** What people quote: "T-" and six digits. */
    number: { type: String, required: true, unique: true },

    /** The account that opened it. Null when the person was not signed in. */
    user_id: { type: Schema.Types.ObjectId, ref: "User", default: null },
    name: { type: String, required: true, maxlength: TICKET_NAME_MAX },
    email: { type: String, required: true, lowercase: true, trim: true, maxlength: TICKET_EMAIL_MAX },
    /** Who they wrote as. "business" when the session was acting for a business. */
    who: { type: String, enum: ["customer", "business"], default: "customer" },
    business_id: { type: Schema.Types.ObjectId, ref: "Business", default: null },

    subject: { type: String, required: true, maxlength: TICKET_SUBJECT_MAX },
    category: { type: String, enum: TICKET_CATEGORIES, default: "other" },
    priority: { type: String, enum: TICKET_PRIORITIES, default: "normal" },
    status: { type: String, enum: TICKET_STATUSES, default: "open" },
    /** The admin looking after it. */
    assigned_to: { type: Schema.Types.ObjectId, ref: "User", default: null },

    /** What the person said it is about. Not checked against their account. */
    related: {
      type: new Schema(
        {
          type: { type: String, enum: TICKET_RELATED_TYPES, required: true },
          id: { type: String, required: true, maxlength: 40 },
        },
        { _id: false },
      ),
      default: null,
    },

    messages: { type: [MessageSchema], default: [] },

    /** When an admin first replied. Set once. */
    first_reply_at: { type: Date, default: null },
    solved_at: { type: Date, default: null },
    last_message_at: { type: Date, required: true },
  },
  { timestamps: { createdAt: "created_at", updatedAt: "updated_at" } },
);

// The admin list: one status, longest-waiting or newest first.
SupportTicketSchema.index({ status: 1, last_message_at: -1 });
SupportTicketSchema.index({ assigned_to: 1, status: 1, last_message_at: -1 });
// A person's own requests, newest first.
SupportTicketSchema.index({ user_id: 1, last_message_at: -1 });
// How many requests one email has sent lately (the public form's cap).
SupportTicketSchema.index({ email: 1, created_at: -1 });
// The "first reply" and "solved" tiles.
SupportTicketSchema.index({ first_reply_at: -1 });
SupportTicketSchema.index({ solved_at: -1 });

const SupportTicket = mongoose.models.SupportTicket || mongoose.model("SupportTicket", SupportTicketSchema);
export default SupportTicket;
