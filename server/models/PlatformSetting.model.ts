import mongoose, { Schema } from "mongoose";

// Platform-wide settings an admin can change without a release: one document
// per key. Read and written through server/lib/platformSettings.ts.

const PlatformSettingSchema = new Schema(
  {
    key: { type: String, required: true, unique: true, maxlength: 80 },
    value: { type: Schema.Types.Mixed, default: null },
    updated_by: { type: Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: { createdAt: "created_at", updatedAt: "updated_at" } },
);

const PlatformSetting = mongoose.models.PlatformSetting || mongoose.model("PlatformSetting", PlatformSettingSchema);
export default PlatformSetting;
