import mongoose, { Schema } from "mongoose";

// One line per action an admin takes in the console. Written by
// server/lib/audit.ts (recordAudit); never edited or deleted by the app.

export const AUDIT_AREAS = ["accounts", "money", "content", "settings"] as const;
export type AuditArea = (typeof AUDIT_AREAS)[number];

const AuditLogSchema = new Schema(
  {
    admin_id: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    // Kept as text too, so the line still reads after the admin is removed.
    admin_name: { type: String, default: "" },
    admin_email: { type: String, default: "" },
    area: { type: String, enum: AUDIT_AREAS, required: true },
    // A short machine name, e.g. "business.approve", "points.adjust".
    action: { type: String, required: true, maxlength: 80 },
    // What it was done to.
    target_type: { type: String, default: null, maxlength: 40 },
    target_id: { type: String, default: null, maxlength: 80 },
    target_label: { type: String, default: null, maxlength: 200 },
    // One plain sentence for the list, e.g. "Added 500 points: goodwill".
    summary: { type: String, default: "", maxlength: 400 },
    // Small extra facts (before/after values). No passwords, tokens or card data.
    details: { type: Schema.Types.Mixed, default: null },
  },
  { timestamps: { createdAt: "created_at", updatedAt: false } },
);

AuditLogSchema.index({ created_at: -1 });
AuditLogSchema.index({ area: 1, created_at: -1 });

const AuditLog = mongoose.models.AuditLog || mongoose.model("AuditLog", AuditLogSchema);
export default AuditLog;
