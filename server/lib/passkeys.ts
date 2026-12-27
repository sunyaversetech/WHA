import crypto from "crypto";
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from "@simplewebauthn/server";
import User from "@/server/models/Auth.model";
import AuthChallenge from "@/server/models/AuthChallenge.model";
import Passkey from "@/server/models/Passkey.model";

// Passkeys for the mobile app (WebAuthn). The app asks the phone to make or use
// a passkey for WHA's domain; the phone only agrees when that domain names the
// app, which the two /.well-known files do (see app/.well-known). Settings:
//   PASSKEY_RP_ID            the domain passkeys belong to; default: the host of
//                            NEXT_PUBLIC_APP_URL. Must serve the /.well-known files.
//   APPLE_TEAM_ID            the Apple developer team that signs the iOS app
//   ANDROID_APP_CERT_SHA256  SHA-256 fingerprint(s) of the Android signing
//                            certificate, comma-separated ("AB:CD:…")
//   MOBILE_IOS_BUNDLE_ID / MOBILE_ANDROID_PACKAGE  default com.whaustralia.app

const CHALLENGE_TTL_MS = 5 * 60 * 1000;
const MAX_PASSKEYS = 10;
const APP_ID = "com.whaustralia.app";

export type PasskeyFail = { ok: false; status: number; code: string; message: string };
const fail = (status: number, code: string, message: string): PasskeyFail => ({ ok: false, status, code, message });

export function passkeyRpId(): string {
  const configured = (process.env.PASSKEY_RP_ID ?? "").trim().toLowerCase();
  if (configured) return configured;
  try {
    return new URL(process.env.NEXT_PUBLIC_APP_URL ?? "").hostname;
  } catch {
    return "";
  }
}

export const iosBundleId = () => process.env.MOBILE_IOS_BUNDLE_ID || APP_ID;
export const androidPackage = () => process.env.MOBILE_ANDROID_PACKAGE || APP_ID;
export const appleTeamId = () => (process.env.APPLE_TEAM_ID ?? "").trim();

/** The Android signing certificate fingerprints, as "AB:CD:…" (upper case). */
export function androidFingerprints(): string[] {
  return (process.env.ANDROID_APP_CERT_SHA256 ?? "")
    .split(",")
    .map((f) => f.trim().toUpperCase())
    .filter((f) => /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(f));
}

/** True when at least one platform's app is named, so a phone will agree to a passkey. */
export function passkeysConfigured(): boolean {
  const rp = passkeyRpId();
  return !!rp && rp !== "localhost" && (!!appleTeamId() || androidFingerprints().length > 0);
}

/**
 * Who may have asked for the passkey: iOS reports the domain itself; Android
 * reports the app's signing certificate ("android:apk-key-hash:<base64url>").
 */
function expectedOrigins(): string[] {
  const android = androidFingerprints().map(
    (f) => `android:apk-key-hash:${Buffer.from(f.replace(/:/g, ""), "hex").toString("base64url")}`,
  );
  return [`https://${passkeyRpId()}`, ...android];
}

const NOT_SET_UP = fail(503, "PASSKEYS_UNAVAILABLE", "Passkeys aren’t set up yet");
const EXPIRED = fail(400, "PASSKEY_EXPIRED", "That took too long. Please try again.");
const REFUSED = fail(400, "PASSKEY_INVALID", "We couldn’t verify that passkey. Please try again.");

async function openChallenge(kind: "passkey_register" | "passkey_login", challenge: string, userId?: string) {
  const token = crypto.randomBytes(32).toString("hex");
  if (userId) await AuthChallenge.deleteMany({ user_id: userId, kind });
  await AuthChallenge.create({
    token,
    kind,
    user_id: userId,
    challenge,
    expires_at: new Date(Date.now() + CHALLENGE_TTL_MS),
  });
  return token;
}

/** Takes the challenge: each one can be answered once. */
async function takeChallenge(kind: "passkey_register" | "passkey_login", token: unknown) {
  if (typeof token !== "string" || !token) return null;
  const row: any = await AuthChallenge.findOneAndDelete({ token, kind, expires_at: { $gt: new Date() } });
  return row;
}

/** Step 1 of adding a passkey: what the phone needs to make one for this account. */
export async function passkeyRegistrationOptions(userId: string) {
  if (!passkeysConfigured()) return NOT_SET_UP;
  const user: any = await User.findById(userId).select("email name first_name last_name").lean();
  if (!user) return fail(401, "ACCOUNT_NOT_FOUND", "Account not found");
  const existing: any[] = await Passkey.find({ user_id: userId }).select("credential_id transports").lean();
  if (existing.length >= MAX_PASSKEYS) {
    return fail(400, "TOO_MANY_PASSKEYS", `You can have up to ${MAX_PASSKEYS} passkeys. Remove one first.`);
  }
  const options = await generateRegistrationOptions({
    rpName: "What's Happening Australia",
    rpID: passkeyRpId(),
    userName: user.email,
    userDisplayName: user.name || [user.first_name, user.last_name].filter(Boolean).join(" ") || user.email,
    userID: new TextEncoder().encode(String(userId)),
    attestationType: "none",
    excludeCredentials: existing.map((p) => ({ id: p.credential_id, transports: p.transports })),
    // A passkey the phone can find by itself at log in, behind Face ID, a fingerprint or the screen lock.
    authenticatorSelection: { residentKey: "required", userVerification: "required" },
  });
  const challenge_id = await openChallenge("passkey_register", options.challenge, userId);
  return { ok: true as const, challenge_id, options };
}

/** Step 2: check what the phone made and keep its public key. */
export async function savePasskey(userId: string, body: { challenge_id?: unknown; response?: any; name?: unknown }) {
  if (!passkeysConfigured()) return NOT_SET_UP;
  const row = await takeChallenge("passkey_register", body.challenge_id);
  if (!row || String(row.user_id) !== userId) return EXPIRED;
  if (!body.response || typeof body.response !== "object") return REFUSED;
  let verified;
  try {
    verified = await verifyRegistrationResponse({
      response: body.response,
      expectedChallenge: row.challenge,
      expectedOrigin: expectedOrigins(),
      expectedRPID: passkeyRpId(),
      requireUserVerification: true,
    });
  } catch {
    return REFUSED;
  }
  if (!verified.verified) return REFUSED;
  const { credential, credentialBackedUp } = verified.registrationInfo;
  if (await Passkey.exists({ credential_id: credential.id })) {
    return fail(409, "PASSKEY_EXISTS", "This passkey is already on an account");
  }
  const name = typeof body.name === "string" && body.name.trim() ? body.name.trim().slice(0, 60) : "Passkey";
  await Passkey.create({
    user_id: userId,
    credential_id: credential.id,
    public_key: Buffer.from(credential.publicKey).toString("base64url"),
    counter: credential.counter,
    transports: credential.transports ?? body.response?.response?.transports ?? [],
    name,
    backed_up: credentialBackedUp,
  });
  return { ok: true as const };
}

export async function removePasskey(userId: string, passkeyId: string): Promise<boolean> {
  if (!/^[0-9a-f]{24}$/i.test(passkeyId)) return false;
  const gone = await Passkey.deleteOne({ _id: passkeyId, user_id: userId });
  return gone.deletedCount > 0;
}

/** Step 1 of logging in: no account named, so the phone offers the passkeys it holds for WHA. */
export async function passkeyLoginOptions() {
  if (!passkeysConfigured()) return NOT_SET_UP;
  const options = await generateAuthenticationOptions({ rpID: passkeyRpId(), userVerification: "required" });
  const challenge_id = await openChallenge("passkey_login", options.challenge);
  return { ok: true as const, challenge_id, options };
}

/** Step 2: the passkey's signed answer says whose account it is. Resolves to that person's id. */
export async function verifyPasskeyLogin(body: { challenge_id?: unknown; response?: any }) {
  if (!passkeysConfigured()) return NOT_SET_UP;
  const row = await takeChallenge("passkey_login", body.challenge_id);
  if (!row) return EXPIRED;
  const id = body.response?.id;
  if (typeof id !== "string" || !id) return REFUSED;
  const passkey: any = await Passkey.findOne({ credential_id: id });
  if (!passkey) {
    return fail(401, "PASSKEY_UNKNOWN", "That passkey isn’t on a WHA account any more. Log in another way.");
  }
  let verified;
  try {
    verified = await verifyAuthenticationResponse({
      response: body.response,
      expectedChallenge: row.challenge,
      expectedOrigin: expectedOrigins(),
      expectedRPID: passkeyRpId(),
      credential: {
        id: passkey.credential_id,
        publicKey: new Uint8Array(Buffer.from(passkey.public_key, "base64url")),
        counter: passkey.counter,
        transports: passkey.transports,
      },
      requireUserVerification: true,
    });
  } catch {
    return REFUSED;
  }
  if (!verified.verified) return REFUSED;
  passkey.counter = verified.authenticationInfo.newCounter;
  passkey.backed_up = verified.authenticationInfo.credentialBackedUp;
  passkey.last_used_at = new Date();
  await passkey.save();
  return { ok: true as const, userId: String(passkey.user_id) };
}
