import mongoose, { Schema } from "mongoose";

// A short-lived step in signing in or adding a passkey: the emailed code of
// two-step verification, or the WebAuthn challenge a passkey must sign. The app
// holds `token` and sends it back with the code or the passkey's answer.
const AuthChallengeSchema = new Schema(
  {
    token: { type: String, required: true, unique: true },
    kind: { type: String, enum: ["two_step", "passkey_register", "passkey_login"], required: true },
    // Absent for passkey_login: the passkey itself says who is signing in.
    user_id: { type: Schema.Types.ObjectId, ref: "User", default: undefined },
    // two_step: sha256 of the emailed code.
    code_hash: { type: String, default: undefined },
    attempts: { type: Number, default: 0 },
    sends: { type: Number, default: 1 },
    // passkey_*: the WebAuthn challenge (base64url).
    challenge: { type: String, default: undefined },
    expires_at: { type: Date, required: true },
  },
  { timestamps: true },
);

// Mongo deletes the document once expires_at is in the past.
AuthChallengeSchema.index({ expires_at: 1 }, { expireAfterSeconds: 0 });

const AuthChallenge =
  mongoose.models.AuthChallenge || mongoose.model("AuthChallenge", AuthChallengeSchema);

export default AuthChallenge;
