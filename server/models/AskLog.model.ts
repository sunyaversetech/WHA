import mongoose, { Schema } from "mongoose";

// One line per Ask WHA question, for the admin console (how it is doing, and
// which questions found nothing). Kept anonymous on purpose: no user id, and
// the question is stored with emails, phone numbers and long numbers taken
// out (server/lib/askLog.ts). Lines delete themselves after 90 days.

export const ASK_LOG_KEEP_DAYS = 90;

const AskLogSchema = new Schema(
  {
    /** The question as asked, cleaned of personal details and cut short. */
    question: { type: String, required: true, maxlength: 200 },
    /** The question in a plain form, so the same question groups together. */
    key: { type: String, required: true, maxlength: 120 },
    city: { type: String, default: null, maxlength: 60 },
    /** How many picks came back. */
    results: { type: Number, required: true, min: 0 },
    /** Nothing matched as asked, so the answer looked wider (or showed what's popular). */
    relaxed: { type: Boolean, default: false },
    /** A short follow-up that narrowed an earlier answer ("free ones"). */
    follow_up: { type: Boolean, default: false },
    /** What read the question: the word rules, or a language model. */
    answered_by: { type: String, enum: ["rules", "model"], default: "rules" },
    /** Only set when a language model answered and reported its usage. */
    input_tokens: { type: Number, default: null },
    output_tokens: { type: Number, default: null },
    duration_ms: { type: Number, default: null },
    error: { type: Boolean, default: false },
  },
  { timestamps: { createdAt: "created_at", updatedAt: false } },
);

AskLogSchema.index({ created_at: 1 }, { expireAfterSeconds: ASK_LOG_KEEP_DAYS * 86_400 });

const AskLog = mongoose.models.AskLog || mongoose.model("AskLog", AskLogSchema);
export default AskLog;
