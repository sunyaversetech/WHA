import crypto from "crypto";
import mongoose from "mongoose";
import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
import logger from "@/lib/logger";
import { sendSimpleMail } from "@/lib/mail";
import { SITE_URL } from "@/lib/seo";
import SupportTicket, {
  TICKET_CATEGORIES,
  TICKET_EMAIL_MAX,
  TICKET_NAME_MAX,
  TICKET_RELATED_TYPES,
  TICKET_SUBJECT_MAX,
  TICKET_TEXT_MAX,
  type TicketCategory,
  type TicketRelatedType,
} from "@/server/models/SupportTicket.model";
import { getClientIp } from "./mobileRateLimit";

// Support tickets: cleaning what people send, the limits on the public form,
// ticket numbers, the shapes the routes return, and the emails.

// ── Reading and cleaning input ──────────────────────────────────────────────

/** The largest request body a support route reads. */
const MAX_BODY_BYTES = 16 * 1024;

/** The request's JSON object, or null when it is missing, too big or not an object. */
export async function readJsonObject(req: Request): Promise<Record<string, unknown> | null> {
  const declared = Number(req.headers.get("content-length") ?? 0);
  if (declared > MAX_BODY_BYTES) return null;
  const raw = await req.text().catch(() => "");
  if (!raw || Buffer.byteLength(raw, "utf8") > MAX_BODY_BYTES) return null;
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

// Control characters other than tab and new line, and the marks that reverse
// or hide text. Joiners used by emoji and some scripts are kept.
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u2028-\u202E\u2066-\u2069\uFEFF]/g;

/** One line of plain text: no control characters or line breaks, spaces collapsed. */
export function cleanLine(v: unknown): string {
  if (typeof v !== "string") return "";
  return v.replace(/[\r\n\t]+/g, " ").replace(CONTROL, "").replace(/\s{2,}/g, " ").trim();
}

/** Plain text that keeps its line breaks (at most two in a row). */
export function cleanText(v: unknown): string {
  if (typeof v !== "string") return "";
  return v
    .replace(/\r\n?/g, "\n")
    .replace(CONTROL, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

const EMAIL_RX = /^[^\s@<>()[\]\\,;:"]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;

export function cleanEmail(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const email = v.trim().toLowerCase();
  if (!email || email.length > TICKET_EMAIL_MAX || !EMAIL_RX.test(email)) return null;
  return email;
}

export type FieldError = { message: string; field: string };

/** A new message for a ticket, or why it can't be used. */
export function parseMessageText(v: unknown): { ok: true; text: string } | { ok: false; error: FieldError } {
  if (typeof v !== "string") return { ok: false, error: { field: "text", message: "Write your message" } };
  const text = cleanText(v);
  if (text.length < 2) return { ok: false, error: { field: "text", message: "Write your message" } };
  if (text.length > TICKET_TEXT_MAX) {
    return { ok: false, error: { field: "text", message: `Keep your message under ${TICKET_TEXT_MAX} characters` } };
  }
  return { ok: true, text };
}

export type NewTicketFields = {
  subject: string;
  category: TicketCategory;
  text: string;
  related: { type: TicketRelatedType; id: string } | null;
};

/** The parts of a new ticket that anyone sends, signed in or not. */
export function parseNewTicket(body: Record<string, unknown>): { ok: true; value: NewTicketFields } | { ok: false; error: FieldError } {
  const subject = cleanLine(body.subject);
  if (subject.length < 3) return { ok: false, error: { field: "subject", message: "Add a short subject" } };
  if (subject.length > TICKET_SUBJECT_MAX) {
    return { ok: false, error: { field: "subject", message: `Keep the subject under ${TICKET_SUBJECT_MAX} characters` } };
  }

  const category = typeof body.category === "string" ? body.category : "other";
  if (!TICKET_CATEGORIES.includes(category as TicketCategory)) {
    return { ok: false, error: { field: "category", message: "Choose what this is about" } };
  }

  const message = parseMessageText(body.message);
  if (!message.ok) return { ok: false, error: { ...message.error, field: "message" } };

  let related: NewTicketFields["related"] = null;
  if (body.related != null) {
    const r = body.related as { type?: unknown; id?: unknown };
    const okType = typeof r === "object" && typeof r.type === "string" && TICKET_RELATED_TYPES.includes(r.type as TicketRelatedType);
    const okId = typeof r === "object" && typeof r.id === "string" && /^[a-f0-9]{24}$/i.test(r.id);
    if (!okType || !okId) return { ok: false, error: { field: "related", message: "That booking, order, business or event can't be linked" } };
    related = { type: r.type as TicketRelatedType, id: (r.id as string).toLowerCase() };
  }

  return { ok: true, value: { subject, category: category as TicketCategory, text: message.text, related } };
}

/** A name for a ticket from someone who is not signed in. */
export function parseGuestName(v: unknown): string | null {
  const name = cleanLine(v);
  return name.length >= 2 && name.length <= TICKET_NAME_MAX ? name : null;
}

export const displayName = (u: { name?: string | null; first_name?: string | null; last_name?: string | null } | null | undefined) =>
  cleanLine(u?.name || [u?.first_name, u?.last_name].filter(Boolean).join(" ")).slice(0, TICKET_NAME_MAX);

// ── Limits ──────────────────────────────────────────────────────────────────
// On top of the site-wide limit in proxy.ts (20 requests per 10 seconds).
// Like that one, these are skipped when Upstash is not configured; the daily
// caps below are counted in the database and always apply.

const hasUpstash = () => !!process.env.UPSTASH_REDIS_REST_URL && !!process.env.UPSTASH_REDIS_REST_TOKEN;

let redis: Redis | null = null;
const limiters = new Map<string, Ratelimit>();

function limiter(name: string, max: number, window: Parameters<typeof Ratelimit.slidingWindow>[1]): Ratelimit {
  let l = limiters.get(name);
  if (!l) {
    redis ??= new Redis({
      url: process.env.UPSTASH_REDIS_REST_URL!,
      token: process.env.UPSTASH_REDIS_REST_TOKEN!,
      // Stops Next.js caching the calls underneath the limiter (see mobileRateLimit.ts).
      cache: "no-store",
    });
    l = new Ratelimit({ redis, limiter: Ratelimit.slidingWindow(max, window), analytics: true, prefix: `@support-${name}` });
    limiters.set(name, l);
  }
  return l;
}

async function allow(name: string, max: number, window: Parameters<typeof Ratelimit.slidingWindow>[1], key: string): Promise<boolean> {
  if (!hasUpstash()) return true;
  try {
    const { success } = await limiter(name, max, window).limit(key);
    return success;
  } catch (err) {
    logger.error({ err, name }, "Support rate limiter failed");
    return true;
  }
}

const emailKey = (email: string) => crypto.createHash("sha256").update(email).digest("hex").slice(0, 32);

/** New tickets: 5 an hour per network when signed out, 10 an hour per account. */
export function allowNewTicket(req: Request, userId: string | null): Promise<boolean> {
  return userId ? allow("new-user", 10, "1 h", userId) : allow("new-guest", 5, "1 h", getClientIp(req));
}

/** Signed out: one email address gets at most 3 confirmation emails an hour. */
export function allowGuestEmail(email: string): Promise<boolean> {
  return allow("new-email", 3, "1 h", emailKey(email));
}

/** Replies: 20 per 10 minutes per account. */
export function allowReply(userId: string): Promise<boolean> {
  return allow("reply", 20, "10 m", userId);
}

/** Counted in the database: at most this many new tickets in 24 hours. */
export const DAILY_TICKETS_PER_EMAIL = 10;
export const DAILY_TICKETS_PER_ACCOUNT = 20;

export async function underDailyCap(who: { userId: string | null; email: string }): Promise<boolean> {
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const [byEmail, byAccount] = await Promise.all([
    SupportTicket.countDocuments({ email: who.email, created_at: { $gte: since } }),
    who.userId ? SupportTicket.countDocuments({ user_id: who.userId, created_at: { $gte: since } }) : Promise.resolve(0),
  ]);
  return byEmail < DAILY_TICKETS_PER_EMAIL && byAccount < DAILY_TICKETS_PER_ACCOUNT;
}

// ── Creating ────────────────────────────────────────────────────────────────

const newNumber = () => `T-${String(crypto.randomInt(0, 1_000_000)).padStart(6, "0")}`;

export type NewTicket = NewTicketFields & {
  user_id: string | null;
  name: string;
  email: string;
  who: "customer" | "business";
  business_id: string | null;
};

/** Saves a new ticket under a number nobody else has. */
export async function createTicket(t: NewTicket) {
  const now = new Date();
  for (let attempt = 0; ; attempt++) {
    try {
      return await SupportTicket.create({
        number: newNumber(),
        user_id: t.user_id,
        name: t.name,
        email: t.email,
        who: t.who,
        business_id: t.business_id,
        subject: t.subject,
        category: t.category,
        related: t.related,
        messages: [{ from: "customer", author_id: t.user_id, author_name: t.name, text: t.text, at: now }],
        last_message_at: now,
      });
    } catch (err: any) {
      // The number is taken: draw another.
      const taken = err?.code === 11000 && (err?.keyPattern?.number || /number/.test(String(err?.message)));
      if (!taken || attempt >= 7) throw err;
    }
  }
}

export const isTicketId = (id: unknown): id is string => typeof id === "string" && mongoose.isValidObjectId(id) && /^[a-f0-9]{24}$/i.test(id);

// ── What the routes return ──────────────────────────────────────────────────

const iso = (d: unknown) => (d ? new Date(d as string | Date).toISOString() : null);

export function messageView(m: any) {
  return {
    id: String(m._id),
    from: m.from as "customer" | "admin",
    // The person sees "WHA Support" and the admin's first name, never their account.
    author_name: (m.author_name as string) || (m.from === "admin" ? "WHA Support" : ""),
    text: m.text as string,
    at: iso(m.at) as string,
  };
}

/** A ticket as its owner sees it in a list. */
export function ownTicketSummary(t: any) {
  const last = t.messages?.[t.messages.length - 1];
  return {
    id: String(t._id),
    number: t.number as string,
    subject: t.subject as string,
    category: t.category as TicketCategory,
    status: t.status as "open" | "waiting" | "solved",
    created_at: iso(t.created_at) as string,
    last_message_at: iso(t.last_message_at) as string,
    last_message_from: (last?.from ?? "customer") as "customer" | "admin",
    message_count: (t.messages?.length ?? 0) as number,
  };
}

/** A ticket as its owner sees it, with the conversation. Admin-only fields are left out. */
export function ownTicketDetail(t: any) {
  return {
    ...ownTicketSummary(t),
    related: t.related ? { type: t.related.type as TicketRelatedType, id: String(t.related.id) } : null,
    messages: (t.messages ?? []).map((m: any) => messageView({ ...m, author_name: m.from === "admin" ? adminFirstName(m.author_name) : m.author_name })),
  };
}

/** Only an admin's first name goes to the person. */
export function adminFirstName(name: unknown): string {
  const first = cleanLine(name).split(" ")[0] ?? "";
  return first ? `${first} at WHA` : "WHA Support";
}

// ── Emails ──────────────────────────────────────────────────────────────────

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

const siteUrl = () => (process.env.NEXT_PUBLIC_APP_URL || SITE_URL).replace(/\/+$/, "");

function shell(inner: string) {
  return `<div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; border: 1px solid #e3e9f2; border-radius: 12px; overflow: hidden;">
  <div style="background-color: #051e3a; padding: 18px 24px;"><span style="color: #ffffff; font-size: 18px; font-weight: bold;">WHA Support</span></div>
  <div style="padding: 24px; color: #3d4b60; font-size: 15px; line-height: 1.6;">${inner}</div>
  <div style="background-color: #f4f7fc; padding: 14px 24px; font-size: 12px; color: #5b6b82;">What's Happening Australia. Replies to this email are not read.</div>
</div>`;
}

async function send(email: string, subject: string, text: string, html: string, what: string): Promise<boolean> {
  try {
    const res = await sendSimpleMail(email, subject, text, html);
    if (!res.success) logger.error({ what }, "Support email was not sent");
    return !!res.success;
  } catch (err) {
    logger.error({ err, what }, "Support email was not sent");
    return false;
  }
}

/**
 * "We got your request", with the ticket number. It carries none of what the
 * person typed: the form is public, so the address may not be theirs.
 * Never throws.
 */
export function sendTicketReceivedEmail(t: { number: string; email: string; user_id?: unknown }): Promise<boolean> {
  const number = esc(t.number);
  const where = t.user_id
    ? `You can read the conversation and reply at ${siteUrl()}/support.`
    : `We'll reply to this email address. If you need to add something, send a new request at ${siteUrl()}/support and quote ${t.number}.`;
  const text = `We've got your request. Your ticket number is ${t.number}.\n\n${where}\n\nIf you didn't contact WHA Support, you can ignore this email.`;
  const html = shell(
    `<p style="margin: 0 0 12px;">We've got your request.</p>
     <p style="margin: 0 0 12px;">Your ticket number is <strong style="color: #051e3a; font-family: monospace; font-size: 17px;">${number}</strong></p>
     <p style="margin: 0 0 12px;">${esc(where)}</p>
     <p style="margin: 0; font-size: 13px; color: #5b6b82;">If you didn't contact WHA Support, you can ignore this email.</p>`,
  );
  return send(t.email, `We've got your request (${t.number})`, text, html, "ticket received");
}

/** An admin's reply, sent to the person with the ticket number. Never throws. */
export function sendTicketReplyEmail(t: { number: string; email: string; subject: string; user_id?: unknown; _id: unknown }, reply: string): Promise<boolean> {
  const how = t.user_id
    ? `To reply, open your request at ${siteUrl()}/support/requests/${String(t._id)}`
    : `To reply, send a new request at ${siteUrl()}/support and quote ${t.number}.`;
  const text = `WHA Support replied to your request ${t.number} (${t.subject}).\n\n${reply}\n\n${how}`;
  const html = shell(
    `<p style="margin: 0 0 12px;">WHA Support replied to your request <strong style="color: #051e3a;">${esc(t.number)}</strong> (${esc(t.subject)}).</p>
     <div style="margin: 0 0 16px; padding: 14px 16px; background-color: #f4f7fc; border-radius: 10px; color: #051e3a; white-space: pre-wrap;">${esc(reply)}</div>
     <p style="margin: 0; font-size: 13px; color: #5b6b82;">${esc(how)}</p>`,
  );
  return send(t.email, `Reply to your request ${t.number}`, text, html, "ticket reply");
}
