import mongoose, { Schema } from "mongoose";

// Notifications for the super admins, shown under the bell in the super-admin
// panel. One row per event, shared by every super admin; read_by holds the
// admins who have read it. dedupe_key stops one event being stored twice.

const AdminNotificationSchema = new Schema(
  {
    kind: { type: String, required: true },
    title: { type: String, required: true, maxlength: 140 },
    body: { type: String, required: true, maxlength: 400 },
    business_id: { type: String, default: null },
    /** Super-admin page to open, e.g. "/super-admin/businesses?highlight=<id>". */
    href: { type: String, default: null },
    read_by: { type: [Schema.Types.ObjectId], default: [] },
    dedupe_key: { type: String, default: null },
  },
  { timestamps: { createdAt: "created_at", updatedAt: false } },
);

AdminNotificationSchema.index({ created_at: -1, _id: -1 });
AdminNotificationSchema.index({ dedupe_key: 1 }, { unique: true, partialFilterExpression: { dedupe_key: { $type: "string" } } });

const AdminNotification =
  mongoose.models.AdminNotification || mongoose.model("AdminNotification", AdminNotificationSchema);
export default AdminNotification;
