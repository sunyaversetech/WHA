import crypto from "crypto";
import User from "@/server/models/Auth.model";
import Business from "@/server/models/Business.model";
import BusinessMember, { type MemberRole } from "@/server/models/BusinessMember.model";
import { Employee } from "@/server/models/Employee.model";
import { sendSimpleMail } from "@/lib/mail";
import { sendPushToUser } from "./push";
import { apiOrigin } from "./appLinks";
import { isObjectIdString } from "./businessAccess";
import logger from "@/lib/logger";

// A business's team: memberships, invites and who may manage whom.
//
// An invite is a membership row with status "invited" and the invitee's email.
// The invitee accepts from the app, either signed in with that email, or with
// the token from the invite email (which proves they received it). Owners
// manage admins and staff; admins manage staff. Owners are never changed or
// removed here.

export const INVITE_DAYS = 14;
export const MAX_OPEN_INVITES = 50;
export const RESEND_MINUTES = 10;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ROLE_LABEL: Record<MemberRole, string> = { owner: "an owner", admin: "an admin", staff: "staff" };

export function normalizeEmail(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const email = v.trim().toLowerCase();
  return email.length <= 254 && EMAIL_RE.test(email) ? email : null;
}

/** Owners manage admins and staff; admins manage staff. */
export function canManage(actor: MemberRole, target: MemberRole): boolean {
  if (target === "owner") return false;
  return actor === "owner" || (actor === "admin" && target === "staff");
}

export function inviteToken(): { raw: string; hash: string } {
  const raw = crypto.randomBytes(32).toString("base64url");
  return { raw, hash: hashInviteToken(raw) };
}

export function hashInviteToken(raw: string): string {
  return crypto.createHash("sha256").update(raw).digest("hex");
}

function sameHash(a: string, b: string): boolean {
  const x = Buffer.from(a, "hex");
  const y = Buffer.from(b, "hex");
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

export const isExpired = (m: { invite_expires_at?: Date | null }) =>
  !!m.invite_expires_at && new Date(m.invite_expires_at).getTime() < Date.now();

// ---------------------------------------------------------------------------
// Views
// ---------------------------------------------------------------------------

export function toMemberView(m: any, person: any | null, viewer: { id: string; role: MemberRole }) {
  const invited = m.status === "invited";
  return {
    id: String(m._id),
    user_id: m.user_id ? String(m.user_id) : null,
    name: person?.name ?? m.invite_name ?? null,
    // Staff see who is on the team, not their email addresses.
    email: viewer.role === "staff" ? undefined : person?.email ?? m.invite_email ?? null,
    image: person?.image ?? null,
    role: m.role as MemberRole,
    status: m.status as "active" | "invited",
    invite_sent_at: invited ? m.invite_sent_at ?? m.createdAt ?? null : null,
    invite_expires_at: invited ? m.invite_expires_at ?? null : null,
    expired: invited && isExpired(m),
    joined_at: m.joined_at ?? null,
    employee_id: m.employee_id ? String(m.employee_id) : null,
    is_you: !!m.user_id && String(m.user_id) === viewer.id,
  };
}

const RANK: Record<string, number> = { owner: 0, admin: 1, staff: 2 };

/** The team as a member sees it: owners, admins, staff, then open invites (not for staff). */
export async function listMembers(businessId: string, viewer: { id: string; role: MemberRole }) {
  const statuses = viewer.role === "staff" ? ["active"] : ["active", "invited"];
  const rows = await BusinessMember.find({ business_id: businessId, status: { $in: statuses } }).lean<any[]>();
  const people = await User.find({ _id: { $in: rows.filter((r) => r.user_id).map((r) => r.user_id) } })
    .select("name email image")
    .lean<any[]>();
  const byId = new Map(people.map((p) => [String(p._id), p]));
  return rows
    .sort(
      (a, b) =>
        Number(a.status === "invited") - Number(b.status === "invited") ||
        RANK[a.role] - RANK[b.role] ||
        new Date(a.joined_at ?? a.createdAt).getTime() - new Date(b.joined_at ?? b.createdAt).getTime(),
    )
    .map((m) => toMemberView(m, m.user_id ? byId.get(String(m.user_id)) ?? null : null, viewer));
}

// ---------------------------------------------------------------------------
// Checks
// ---------------------------------------------------------------------------

export type TeamError = { ok: false; status: number; code: string; message: string; field?: string; meta?: Record<string, unknown> };

/** A bookable profile (Employee) of this business that no other member is linked to. */
export async function checkEmployeeLink(
  businessId: string,
  employeeId: unknown,
  exceptMemberId?: string,
): Promise<TeamError | null> {
  if (employeeId === null) return null;
  if (!isObjectIdString(employeeId)) {
    return { ok: false, status: 400, code: "INVALID_FIELD", message: "employee_id must be an id", field: "employee_id" };
  }
  const employee = await Employee.exists({ _id: employeeId, business_id: String(businessId) });
  if (!employee) {
    return { ok: false, status: 404, code: "EMPLOYEE_NOT_FOUND", message: "No such team profile in this business", field: "employee_id" };
  }
  const taken = await BusinessMember.exists({
    business_id: businessId,
    employee_id: employeeId,
    status: { $in: ["active", "invited"] },
    ...(exceptMemberId ? { _id: { $ne: exceptMemberId } } : {}),
  });
  if (taken) {
    return { ok: false, status: 409, code: "EMPLOYEE_LINKED", message: "Someone else is already linked to this profile", field: "employee_id" };
  }
  return null;
}

/**
 * The open invite `inviteId`, if this person may answer it: either the invite
 * was sent to their account's email, or they hold the invite email's token.
 */
export async function findInviteFor(
  person: { id: string; email?: string | null },
  inviteId: string,
  token: unknown,
): Promise<{ ok: true; invite: any; business: any } | TeamError> {
  const notFound: TeamError = { ok: false, status: 404, code: "INVITE_NOT_FOUND", message: "Invite not found" };
  if (!isObjectIdString(inviteId)) return notFound;
  const invite = await BusinessMember.findOne({ _id: inviteId, status: "invited" }).select("+invite_token_hash").lean<any>();
  if (!invite) return notFound;
  const byToken =
    typeof token === "string" && token.length > 0 && !!invite.invite_token_hash &&
    sameHash(hashInviteToken(token), invite.invite_token_hash);
  const byEmail = !!person.email && person.email.toLowerCase() === invite.invite_email;
  if (!byToken && !byEmail) return notFound;
  if (isExpired(invite)) {
    return { ok: false, status: 410, code: "INVITE_EXPIRED", message: "This invite has expired. Ask for a new one." };
  }
  const business = await Business.findById(invite.business_id).lean<any>();
  if (!business || business.status === "closed") {
    return { ok: false, status: 410, code: "INVITE_EXPIRED", message: "This business is no longer on WHA" };
  }
  return { ok: true, invite, business };
}

// ---------------------------------------------------------------------------
// Messages
// ---------------------------------------------------------------------------

/** Email the invite (with its accept link) and push to the invitee if they have an account. Never throws. */
export async function deliverInvite(invite: any, business: any, inviterName: string, rawToken: string): Promise<void> {
  try {
    const link = `${apiOrigin()}/api/mobile/v1/invites/open?${new URLSearchParams({ id: String(invite._id), token: rawToken })}`;
    const expires = new Date(invite.invite_expires_at).toLocaleDateString("en-AU", {
      timeZone: "Australia/Sydney",
      day: "numeric",
      month: "long",
      year: "numeric",
    });
    const subject = `${inviterName} invited you to join ${business.business_name} on WHA`;
    const text =
      `${inviterName} invited you to join ${business.business_name} on What's Happening Australia as ${ROLE_LABEL[invite.role as MemberRole]}.\n\n` +
      `To accept, open this link on your phone:\n${link}\n\n` +
      `Or open the WHA app and sign in as ${invite.invite_email}. The invite expires on ${expires}.\n\n` +
      `If you weren't expecting this, you can ignore this email.`;
    await sendSimpleMail(invite.invite_email, subject, text);

    const account = await User.findOne({ email: invite.invite_email, deletedAt: null }).select("_id").lean<any>();
    if (account) {
      await sendPushToUser(String(account._id), {
        title: subject,
        body: "Open WHA to accept or decline.",
        data: { type: "business_invite", related_id: String(invite._id) },
      });
    }
  } catch (err) {
    logger.error({ err, invite: String(invite._id) }, "Failed to deliver business invite");
  }
}
