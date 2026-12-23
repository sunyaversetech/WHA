import { randomInt } from "crypto";
import { connectToDb } from "@/lib/db";
import User from "@/server/models/Auth.model";
import EmailVerification from "@/server/models/EmailVerification.model";
import { sendSignupVerificationCode } from "@/lib/mail";

// The sign-up email code step, shared by the web routes
// (/api/auth/send-verification-code, /api/auth/verify-signup-code) and the
// mobile ones (/api/mobile/v1/auth/email-code[/verify]). Messages and statuses
// are the ones the web routes have always returned.

const CODE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const MAX_ATTEMPTS = 5;
const VERIFIED_TTL_MS = 30 * 60 * 1000; // time to finish signing up

export type EmailCodeResult =
  | { ok: true; message: string }
  | { ok: false; status: number; message: string; code: string };

const fail = (status: number, code: string, message: string): EmailCodeResult => ({
  ok: false,
  status,
  code,
  message,
});

export function normalizeEmail(raw: unknown): string {
  return typeof raw === "string" ? raw.trim().toLowerCase() : "";
}

/** Email a 6-digit sign-up code to an address that has no account yet. */
export async function sendSignupCode(rawEmail: unknown): Promise<EmailCodeResult> {
  await connectToDb();
  const email = normalizeEmail(rawEmail);
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return fail(400, "INVALID_EMAIL", "Please enter a valid email address");
  }
  if (await User.findOne({ email })) {
    return fail(400, "EMAIL_TAKEN", "An account with this email already exists");
  }
  const code = randomInt(100000, 1000000).toString();
  await EmailVerification.findOneAndUpdate(
    { email },
    { email, code, verified: false, attempts: 0, expires_at: new Date(Date.now() + CODE_TTL_MS) },
    { upsert: true },
  );
  await sendSignupVerificationCode(email, code);
  return { ok: true, message: "Verification code sent" };
}

/** Check a sign-up code. A verified email may then register for 30 minutes. */
export async function verifySignupCode(rawEmail: unknown, rawCode: unknown): Promise<EmailCodeResult> {
  await connectToDb();
  const email = normalizeEmail(rawEmail);
  if (!email || !rawCode) {
    return fail(400, "CODE_REQUIRED", "Email and code are required");
  }
  const record = await EmailVerification.findOne({ email });
  if (!record) {
    return fail(400, "NO_CODE", "No verification in progress for this email. Please request a new code.");
  }
  if (record.expires_at < new Date()) {
    return fail(400, "CODE_EXPIRED", "This code has expired. Please request a new one.");
  }
  if (record.attempts >= MAX_ATTEMPTS) {
    return fail(400, "TOO_MANY_ATTEMPTS", "Too many incorrect attempts. Please request a new code.");
  }
  if (record.code !== String(rawCode).trim()) {
    record.attempts += 1;
    await record.save();
    return fail(400, "CODE_INCORRECT", "Incorrect code. Please try again.");
  }
  record.verified = true;
  record.expires_at = new Date(Date.now() + VERIFIED_TTL_MS);
  await record.save();
  return { ok: true, message: "Email verified" };
}
