import { Schema, model, models } from "mongoose";

// Owner ID check for the business setup checklist ("Owner ID: driver licence or
// passport"). Done through Stripe Identity, so WHA never stores the ID images:
// only the Stripe VerificationSession id and its outcome live here. `provider`
// leaves room for a manual review path later without a schema change.
//
// Statuses mirror Stripe's VerificationSession.status values.

export const IDENTITY_STATUSES = ["requires_input", "processing", "verified", "canceled"] as const;
export type IdentityStatus = (typeof IDENTITY_STATUSES)[number];

const IdentityVerificationSchema = new Schema(
  {
    business_id: { type: Schema.Types.ObjectId, ref: "Business", required: true, index: true },
    // The person whose ID is checked (the owner who started the check).
    user_id: { type: Schema.Types.ObjectId, ref: "User", required: true },
    provider: { type: String, enum: ["stripe_identity", "manual"], default: "stripe_identity" },
    provider_session_id: { type: String, default: null },
    status: { type: String, enum: IDENTITY_STATUSES, default: "requires_input" },
    document_type: {
      type: String,
      enum: ["driving_license", "passport", "id_card"],
      default: null,
    },
    last_error_code: { type: String, default: null },
    verified_at: { type: Date, default: null },
  },
  { timestamps: true },
);

IdentityVerificationSchema.index(
  { provider_session_id: 1 },
  { unique: true, partialFilterExpression: { provider_session_id: { $type: "string" } } },
);

const IdentityVerification =
  models.IdentityVerification || model("IdentityVerification", IdentityVerificationSchema);

export default IdentityVerification;
