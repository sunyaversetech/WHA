import mongoose, { Schema } from "mongoose";

// A passkey the person can sign in to the app with. Only the public key is
// kept; the private key never leaves their phone or password manager.
const PasskeySchema = new Schema(
  {
    user_id: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    credential_id: { type: String, required: true, unique: true }, // base64url
    public_key: { type: String, required: true }, // base64url COSE key
    counter: { type: Number, default: 0 },
    transports: { type: [String], default: [] },
    // Shown in the app's list: "iPhone", "Android phone".
    name: { type: String, required: true, maxlength: 60 },
    backed_up: { type: Boolean, default: false },
    last_used_at: { type: Date, default: null },
  },
  { timestamps: { createdAt: "created_at", updatedAt: "updated_at" } },
);

const Passkey = mongoose.models.Passkey || mongoose.model("Passkey", PasskeySchema);

export default Passkey;
