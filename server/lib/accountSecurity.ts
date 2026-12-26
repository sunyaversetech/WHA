import crypto from "crypto";
import bcrypt from "bcryptjs";
import User from "@/server/models/Auth.model";
import AuthChallenge from "@/server/models/AuthChallenge.model";
import Passkey from "@/server/models/Passkey.model";
import { sendSimpleMail } from "@/lib/mail";
import { passkeysConfigured } from "./passkeys";

// The app's Privacy & security page: the password, two-step verification and
// the summary the page opens with. Passkeys are in passkeys.ts.

export const MIN_PASSWORD = 8;
const CODE_TTL_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 5;
const MAX_SENDS = 4;

export type SecurityFail = { ok: false; status: number; code: string; message: string };
const fail = (status: number, code: string, message: string): SecurityFail => ({ ok: false, status, code, message });

const sha256 = (raw: string) => crypto.createHash("sha256").update(raw).digest("hex");
const newToken = () => crypto.randomBytes(32).toString("hex");
const newCode = () => crypto.randomInt(100000, 1000000).toString();

/** "a•••@gmail.com": enough to recognise the inbox, not enough to learn it. */
export function maskEmail(email: string): string {
  const [name, domain] = email.split("@");
  if (!domain) return email;
  return `${name.slice(0, Math.min(2, Math.max(1, name.length - 1)))}•••@${domain}`;
}

export type PasskeyView = { id: string; name: string; created_at: string; last_used_at: string | null; synced: boolean };

export async function listPasskeys(userId: string): Promise<PasskeyView[]> {
  const rows: any[] = await Passkey.find({ user_id: userId }).sort({ created_at: 1 }).lean();
  return rows.map((p) => ({
    id: String(p._id),
    name: p.name,
    created_at: new Date(p.created_at).toISOString(),
    last_used_at: p.last_used_at ? new Date(p.last_used_at).toISOString() : null,
    synced: !!p.backed_up,
  }));
}

/** What the Privacy & security page shows. */
export async function securitySummary(userId: string) {
  const user: any = await User.findById(userId).select("+password two_step_enabled provider email").lean();
  return {
    email: user?.email ?? "",
    has_password: !!user?.password,
    two_step: !!user?.two_step_enabled && !!user?.password,
    passkeys: await listPasskeys(userId),
    passkeys_available: passkeysConfigured(),
  };
}

async function passwordMatches(userId: string, password: unknown): Promise<"ok" | "none" | "wrong"> {
  const user: any = await User.findById(userId).select("+password").lean();
  if (!user?.password) return "none";
  if (typeof password !== "string" || !password) return "wrong";
  return (await bcrypt.compare(password, user.password)) ? "ok" : "wrong";
}

const WRONG_PASSWORD = fail(400, "WRONG_PASSWORD", "That password isn’t right");

/**
 * Change the password, or set the first one on an account made with Google or
 * Apple (no current password to check). The caller signs every device out.
 */
export async function changePassword(
  userId: string,
  current: unknown,
  next: unknown,
): Promise<{ ok: true; created: boolean } | SecurityFail> {
  if (typeof next !== "string" || next.length < MIN_PASSWORD) {
    return fail(400, "WEAK_PASSWORD", `Use at least ${MIN_PASSWORD} characters`);
  }
  if (next.length > 200) return fail(400, "WEAK_PASSWORD", "That password is too long");
  const had = await passwordMatches(userId, current);
  if (had === "wrong") return WRONG_PASSWORD;
  if (had === "ok" && current === next) {
    return fail(400, "SAME_PASSWORD", "Choose a password you haven’t used here");
  }
  const hash = await bcrypt.hash(next, await bcrypt.genSalt(10));
  const user: any = await User.findByIdAndUpdate(
    userId,
    { $set: { password: hash }, $unset: { resetPasswordToken: "", resetPasswordExpire: "" } },
    { new: true, runValidators: false },
  );
  if (!user) return fail(401, "ACCOUNT_NOT_FOUND", "Account not found");
  // Best effort: the person should hear about it even if it wasn't them.
  void sendSimpleMail(
    user.email,
    "Your WHA password was changed",
    "Your What's Happening Australia password was just changed. If this wasn't you, reset your password from the log in page straight away.",
  ).catch(() => undefined);
  return { ok: true, created: had === "none" };
}

async function emailCode(email: string, code: string): Promise<boolean> {
  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e1e1e1; border-radius: 10px;">
      <div style="text-align: center; margin-bottom: 20px;">
        <h2 style="color: #1e293b;">Your verification code</h2>
        <p style="color: #64748b;">Enter this code in the WHA app. It expires in 10 minutes.</p>
      </div>
      <div style="background-color: #f8fafc; padding: 30px; text-align: center; border-radius: 8px;">
        <span style="font-size: 32px; font-weight: bold; letter-spacing: 5px; color: #2563eb;">${code}</span>
      </div>
      <div style="margin-top: 20px; text-align: center; color: #94a3b8; font-size: 12px;">
        <p>If you didn't try to log in, someone else has your password. Change it in the app under Settings, Privacy &amp; security.</p>
        <p>&copy; ${new Date().getFullYear()} Whats Happening Australia. All rights reserved.</p>
      </div>
    </div>
  `;
  const sent = await sendSimpleMail(email, "Your WHA verification code", `Your verification code is: ${code}`, html);
  return sent.success;
}

export type TwoStepChallenge = { challenge_id: string; email: string };

/** Email a code and open a challenge for it. Used at log in and when turning two-step on. */
export async function startTwoStep(user: { _id: any; email: string }): Promise<TwoStepChallenge | SecurityFail> {
  const code = newCode();
  const token = newToken();
  await AuthChallenge.deleteMany({ user_id: user._id, kind: "two_step" });
  await AuthChallenge.create({
    token,
    kind: "two_step",
    user_id: user._id,
    code_hash: sha256(code),
    expires_at: new Date(Date.now() + CODE_TTL_MS),
  });
  if (!(await emailCode(user.email, code))) {
    await AuthChallenge.deleteOne({ token });
    return fail(502, "EMAIL_FAILED", "We couldn’t send your code. Try again in a moment.");
  }
  return { challenge_id: token, email: maskEmail(user.email) };
}

const NO_CHALLENGE = fail(400, "CODE_EXPIRED", "This code has expired. Log in again to get a new one.");

/** Send a fresh code for an open challenge (a few times at most). */
export async function resendTwoStep(token: unknown): Promise<TwoStepChallenge | SecurityFail> {
  if (typeof token !== "string" || !token) return NO_CHALLENGE;
  const row: any = await AuthChallenge.findOne({ token, kind: "two_step", expires_at: { $gt: new Date() } });
  if (!row) return NO_CHALLENGE;
  if (row.sends >= MAX_SENDS) return fail(429, "TOO_MANY_CODES", "Too many codes sent. Log in again in a few minutes.");
  const user: any = await User.findById(row.user_id).select("email").lean();
  if (!user) return NO_CHALLENGE;
  const code = newCode();
  row.code_hash = sha256(code);
  row.sends += 1;
  row.attempts = 0;
  row.expires_at = new Date(Date.now() + CODE_TTL_MS);
  await row.save();
  if (!(await emailCode(user.email, code))) {
    return fail(502, "EMAIL_FAILED", "We couldn’t send your code. Try again in a moment.");
  }
  return { challenge_id: token, email: maskEmail(user.email) };
}

/** Check a code. The challenge is used up once it's right. */
export async function finishTwoStep(
  token: unknown,
  code: unknown,
): Promise<{ ok: true; userId: string } | SecurityFail> {
  if (typeof token !== "string" || !token) return NO_CHALLENGE;
  const row: any = await AuthChallenge.findOne({ token, kind: "two_step", expires_at: { $gt: new Date() } });
  if (!row) return NO_CHALLENGE;
  if (row.attempts >= MAX_ATTEMPTS) {
    return fail(400, "TOO_MANY_ATTEMPTS", "Too many incorrect attempts. Log in again to get a new code.");
  }
  const given = sha256(String(code ?? "").trim());
  const right = crypto.timingSafeEqual(Buffer.from(given), Buffer.from(String(row.code_hash)));
  if (!right) {
    row.attempts += 1;
    await row.save();
    return fail(400, "CODE_INCORRECT", "Incorrect code. Please try again.");
  }
  await AuthChallenge.deleteOne({ _id: row._id });
  return { ok: true, userId: String(row.user_id) };
}

/**
 * Turn two-step verification on or off. Both need the password. Turning it on
 * also needs a code from the account's email first, so nobody is locked out by
 * an inbox they can't open: the first call sends the code (`pending`), the
 * second sends it back.
 */
export async function setTwoStep(
  userId: string,
  body: { two_step?: unknown; password?: unknown; challenge_id?: unknown; code?: unknown },
): Promise<{ ok: true; pending?: TwoStepChallenge } | SecurityFail> {
  const on = body.two_step === true;
  if (on && body.challenge_id) {
    const done = await finishTwoStep(body.challenge_id, body.code);
    if (!done.ok) return done;
    if (done.userId !== userId) return NO_CHALLENGE;
    await User.updateOne({ _id: userId }, { $set: { two_step_enabled: true } });
    return { ok: true };
  }
  const check = await passwordMatches(userId, body.password);
  if (check === "none") {
    return fail(400, "NO_PASSWORD", "Set a password first. Two-step verification protects password log in.");
  }
  if (check === "wrong") return WRONG_PASSWORD;
  if (!on) {
    await User.updateOne({ _id: userId }, { $unset: { two_step_enabled: "" } });
    return { ok: true };
  }
  const user: any = await User.findById(userId).select("email").lean();
  if (!user) return fail(401, "ACCOUNT_NOT_FOUND", "Account not found");
  const pending = await startTwoStep(user);
  if ("ok" in pending) return pending;
  return { ok: true, pending };
}
