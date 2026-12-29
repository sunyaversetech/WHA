import User from "@/server/models/Auth.model";
import { sendSimpleMail } from "@/lib/mail";
import type { AdminRole } from "@/server/lib/superAdminAuth";

// The admin team (/api/super-admin/team): who can open the console and with
// which role. An admin is a User with category "super-admin"; admin_role is
// "super" or "admin", and an account with no role is "super".

export const ADMIN_ROLES = ["super", "admin"] as const;

export const isAdminRole = (v: unknown): v is AdminRole => v === "super" || v === "admin";

export const roleOf = (u: { admin_role?: string | null }): AdminRole => (u.admin_role === "admin" ? "admin" : "super");

export const ROLE_LABEL: Record<AdminRole, string> = { super: "Super admin", admin: "Admin" };

/** Fields the team routes may read. Never the password or any token. */
export const ADMIN_FIELDS = "name first_name last_name email image admin_role last_login_at createdAt";

// Accounts that can do everything in the console. A deleted account can't
// sign in, so it never counts as the "last super admin".
const SUPER_FILTER = { category: "super-admin", admin_role: { $ne: "admin" }, deletedAt: null };

export function countSupers(): Promise<number> {
  return User.countDocuments(SUPER_FILTER);
}

export type AdminView = {
  id: string;
  name: string | null;
  email: string;
  image: string | null;
  role: AdminRole;
  last_login_at: string | null;
  created_at: string | null;
  is_you: boolean;
};

export function adminView(u: any, meId: string): AdminView {
  const iso = (d: unknown) => (d ? new Date(d as string).toISOString() : null);
  return {
    id: String(u._id),
    name: u.name || [u.first_name, u.last_name].filter(Boolean).join(" ") || null,
    email: u.email ?? "",
    image: u.image ?? null,
    role: roleOf(u),
    last_login_at: iso(u.last_login_at),
    created_at: iso(u.createdAt),
    is_you: String(u._id) === meId,
  };
}

const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

/**
 * Tells a new admin they have access and how to choose a password. The email
 * carries no password, code or token: the person asks for a reset code
 * themselves on the normal "forgot password" page, so nothing in this email
 * can be used by anyone else.
 */
export async function sendAdminInviteEmail(opts: {
  to: string;
  name: string;
  role: AdminRole;
  invitedBy: string;
  baseUrl: string;
}): Promise<boolean> {
  const base = opts.baseUrl.replace(/\/+$/, "");
  const resetUrl = `${base}/forgot-password`;
  const loginUrl = `${base}/auth/business/login`;
  const by = opts.invitedBy.trim() || "A WHA admin";
  const role = ROLE_LABEL[opts.role];

  const text = [
    `Hi ${opts.name},`,
    "",
    `${by} has added you to the What's Happening Australia admin console as: ${role}.`,
    "",
    "To choose your password:",
    `1. Open ${resetUrl}`,
    `2. Enter this email address (${opts.to}). We'll email you a 6-digit code that lasts 10 minutes.`,
    "3. Enter the code, then choose your password.",
    "",
    `Then sign in at ${loginUrl} with this email address and your new password.`,
    "",
    "If you weren't expecting this, you can ignore this email.",
  ].join("\n");

  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; border: 1px solid #e1e1e1; border-radius: 10px; color: #253247;">
      <h2 style="color: #051e3a; margin: 0 0 12px;">You've been added to the WHA admin console</h2>
      <p style="font-size: 15px; margin: 0 0 16px;">Hi ${escapeHtml(opts.name)},</p>
      <p style="font-size: 15px; margin: 0 0 16px;">${escapeHtml(by)} has added you to the What's Happening Australia admin console as: <strong>${role}</strong>.</p>
      <p style="font-size: 15px; margin: 0 0 8px;"><strong>To choose your password:</strong></p>
      <ol style="font-size: 15px; margin: 0 0 16px; padding-left: 20px;">
        <li>Open <a href="${resetUrl}" style="color: #2563eb;">${resetUrl}</a></li>
        <li>Enter this email address (${escapeHtml(opts.to)}). We'll email you a 6-digit code that lasts 10 minutes.</li>
        <li>Enter the code, then choose your password.</li>
      </ol>
      <p style="font-size: 15px; margin: 0 0 16px;">Then sign in at <a href="${loginUrl}" style="color: #2563eb;">${loginUrl}</a> with this email address and your new password.</p>
      <p style="font-size: 12px; color: #94a3b8; margin: 0;">If you weren't expecting this, you can ignore this email.</p>
    </div>
  `;

  const sent = await sendSimpleMail(opts.to, "You've been added to the WHA admin console", text, html);
  return !!sent.success;
}
