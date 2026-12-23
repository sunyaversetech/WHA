import mongoose, { Schema } from "mongoose";

// The app's notification inbox. A row belongs either to a person (user_id) or to
// a business (business_id, shared by its team). The website's business inbox
// (Notification) stays as it is; the app's business inbox shows both.
// dedupe_key stops a scheduled job from sending the same notice twice.

const AppNotificationSchema = new Schema(
  {
    user_id: { type: Schema.Types.ObjectId, ref: "User", default: null },
    business_id: { type: String, default: null },
    kind: { type: String, required: true },
    title: { type: String, required: true, maxlength: 140 },
    body: { type: String, required: true, maxlength: 400 },
    /** App route to open, e.g. "/booking/<id>". */
    href: { type: String, default: null },
    related_id: { type: String, default: null },
    read_at: { type: Date, default: null },
    dedupe_key: { type: String, default: null },
  },
  { timestamps: { createdAt: "created_at", updatedAt: false } },
);

AppNotificationSchema.index({ user_id: 1, created_at: -1, _id: -1 }, { partialFilterExpression: { user_id: { $type: "objectId" } } });
AppNotificationSchema.index({ business_id: 1, created_at: -1, _id: -1 }, { partialFilterExpression: { business_id: { $type: "string" } } });
AppNotificationSchema.index({ dedupe_key: 1 }, { unique: true, partialFilterExpression: { dedupe_key: { $type: "string" } } });

const AppNotification =
  mongoose.models.AppNotification || mongoose.model("AppNotification", AppNotificationSchema);
export default AppNotification;
