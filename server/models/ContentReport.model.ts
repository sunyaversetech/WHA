import mongoose, { Schema } from "mongoose";

// Something a signed-in person reported: a review, a business or an event.
// One report per person per thing. An admin closes it with an outcome.

export const REPORT_TARGETS = ["review", "business", "event"] as const;
export type ReportTarget = (typeof REPORT_TARGETS)[number];

export const REPORT_REASONS = ["spam", "offensive", "fake", "wrong_info", "other"] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

export const REPORT_OUTCOMES = ["kept", "hidden", "removed"] as const;
export type ReportOutcome = (typeof REPORT_OUTCOMES)[number];

export const REPORT_NOTE_MAX = 500;

const ContentReportSchema = new Schema(
  {
    reporter_id: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    target_type: { type: String, enum: REPORT_TARGETS, required: true },
    target_id: { type: String, required: true },
    // The business the reported thing belongs to, when it could be found.
    business_id: { type: String, default: null },
    reason: { type: String, enum: REPORT_REASONS, required: true },
    note: { type: String, default: null, maxlength: REPORT_NOTE_MAX },
    status: { type: String, enum: ["open", "done"], default: "open", index: true },
    outcome: { type: String, enum: [...REPORT_OUTCOMES, null], default: null },
    handled_by: { type: Schema.Types.ObjectId, ref: "User", default: null },
    handled_by_name: { type: String, default: null },
    handled_at: { type: Date, default: null },
    admin_note: { type: String, default: null, maxlength: REPORT_NOTE_MAX },
    // Kept so a report of a removed review still shows what it said.
    snapshot: {
      type: new Schema(
        {
          text: { type: String, default: null, maxlength: 600 },
          rating: { type: Number, default: null },
          author_id: { type: String, default: null },
          author_name: { type: String, default: null },
          title: { type: String, default: null, maxlength: 200 },
        },
        { _id: false },
      ),
      default: undefined,
    },
  },
  { timestamps: { createdAt: "created_at", updatedAt: "updated_at" } },
);

ContentReportSchema.index({ reporter_id: 1, target_type: 1, target_id: 1 }, { unique: true });
ContentReportSchema.index({ target_type: 1, target_id: 1 });
ContentReportSchema.index({ status: 1, created_at: -1 });

const ContentReport = mongoose.models.ContentReport || mongoose.model("ContentReport", ContentReportSchema);
export default ContentReport;
