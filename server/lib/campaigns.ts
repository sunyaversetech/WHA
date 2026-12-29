import { randomUUID } from "crypto";
import mongoose from "mongoose";
import Campaign, {
  CAMPAIGN_AUDIENCES,
  CAMPAIGN_CHANNELS,
  CAMPAIGN_LIMITS,
  type CampaignAudience,
  type CampaignChannel,
} from "@/server/models/Campaign.model";
import User from "@/server/models/Auth.model";
import PushToken from "@/server/models/PushToken.model";
import BusinessMember from "@/server/models/BusinessMember.model";
import { notifyUser, saveToInbox } from "./notify";
import { sendPushToUser } from "./push";
import { sendSimpleMail } from "@/lib/mail";
import { apiOrigin } from "./appLinks";
import { canMakeUnsubscribeLinks, unsubscribeUrl } from "./unsubscribe";
import logger from "@/lib/logger";

// Marketing campaigns from the admin console.
//
// Who gets one: accounts that agreed to "offers and news" (marketing_opt_in,
// which is also the app's "offers" push setting), that are not deleted or
// blocked. Email also needs a confirmed email address. Each email names
// What's Happening Australia and carries an unsubscribe link.
//
// Sending works through the audience in account order, a few people at a
// time, and saves where it got to after each few. Only one run can hold a
// campaign (lock_id + locked_until), and a run that stops part-way is carried
// on by the next one from the saved place.

/** The most people one campaign is sent to. The rest are counted as skipped. */
export const MAX_RECIPIENTS = 20_000;
/** A campaign can be scheduled this far ahead. */
export const MAX_SCHEDULE_DAYS = 90;

const BATCH = 100;
/** People sent to at once; progress is saved after each group. */
const GROUP = 10;
/** How long a run holds a campaign without saving progress before another run may take it. */
const LEASE_MS = 3 * 60_000;
/** Times a campaign may stop on an error and be carried on before it is marked as failed. */
const MAX_ERRORS = 5;

const SENDER = "What's Happening Australia";

// ── Checking what an admin typed ────────────────────────────────────────────

export type CampaignInput = {
  title: string;
  message_title: string;
  message_body: string;
  link: string | null;
  channels: CampaignChannel[];
  audience: CampaignAudience;
  city: string | null;
};

type Invalid = { ok: false; field: string; message: string };

const tidy = (v: unknown) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");

/** Channels, audience and city from a request body. */
export function checkAudience(body: unknown): { ok: true; value: Pick<CampaignInput, "channels" | "audience" | "city"> } | Invalid {
  const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const channels = Array.isArray(b.channels) ? CAMPAIGN_CHANNELS.filter((c) => (b.channels as unknown[]).includes(c)) : [];
  if (!channels.length) return { ok: false, field: "channels", message: "Choose at least one way to send: app notice and push, or email" };
  if (!CAMPAIGN_AUDIENCES.includes(b.audience as CampaignAudience)) {
    return { ok: false, field: "audience", message: "Choose who to send to: customers or business owners" };
  }
  const city = tidy(b.city);
  if (city.length > CAMPAIGN_LIMITS.city) return { ok: false, field: "city", message: `City can be up to ${CAMPAIGN_LIMITS.city} characters` };
  return { ok: true, value: { channels, audience: b.audience as CampaignAudience, city: city || null } };
}

/** A whole campaign from a request body. */
export function checkCampaign(body: unknown): { ok: true; value: CampaignInput } | Invalid {
  const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const title = tidy(b.title);
  if (title.length < 2 || title.length > CAMPAIGN_LIMITS.title) {
    return { ok: false, field: "title", message: `Give the campaign a name of 2 to ${CAMPAIGN_LIMITS.title} characters` };
  }
  const messageTitle = tidy(b.message_title);
  if (messageTitle.length < 2 || messageTitle.length > CAMPAIGN_LIMITS.message_title) {
    return { ok: false, field: "message_title", message: `The message title needs 2 to ${CAMPAIGN_LIMITS.message_title} characters` };
  }
  const messageBody = typeof b.message_body === "string" ? b.message_body.replace(/[ \t]+/g, " ").replace(/\s*\n\s*/g, "\n").trim() : "";
  if (messageBody.length < 2 || messageBody.length > CAMPAIGN_LIMITS.message_body) {
    return { ok: false, field: "message_body", message: `The message needs 2 to ${CAMPAIGN_LIMITS.message_body} characters` };
  }
  const link = typeof b.link === "string" ? b.link.trim() : "";
  if (link && (!/^\/[A-Za-z0-9\-._~/?=&%#:@+,;!$'()*]*$/.test(link) || link.startsWith("//") || link.length > CAMPAIGN_LIMITS.link)) {
    return { ok: false, field: "link", message: "The link must be a path inside WHA that starts with /, such as /deals" };
  }
  const who = checkAudience(b);
  if (!who.ok) return who;
  return { ok: true, value: { title, message_title: messageTitle, message_body: messageBody, link: link || null, ...who.value } };
}

/** A send time from a request body: null means now. */
export function checkWhen(value: unknown, now = new Date()): { ok: true; at: Date | null } | Invalid {
  if (value == null || value === "") return { ok: true, at: null };
  const at = typeof value === "string" ? new Date(value) : null;
  if (!at || Number.isNaN(at.getTime())) return { ok: false, field: "scheduled_at", message: "Choose a date and time" };
  if (at.getTime() < now.getTime() + 60_000) return { ok: false, field: "scheduled_at", message: "Choose a time that is still ahead" };
  if (at.getTime() > now.getTime() + MAX_SCHEDULE_DAYS * 86_400_000) {
    return { ok: false, field: "scheduled_at", message: `A campaign can be scheduled up to ${MAX_SCHEDULE_DAYS} days ahead` };
  }
  return { ok: true, at };
}

/** Why email can't be sent from this server right now, or null when it can. */
export function emailProblem(): string | null {
  if (!process.env.MAIL_TOKEN) return "Email isn't set up on this server (MAIL_TOKEN), so the email part can't be sent.";
  if (!canMakeUnsubscribeLinks()) {
    return "Unsubscribe links can't be made on this server (NEXT_PUBLIC_APP_URL and NEXT_AUTH_SECRET), so marketing email can't be sent.";
  }
  return null;
}

// ── Who a campaign reaches ──────────────────────────────────────────────────

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

type Audience = { audience: CampaignAudience; city: string | null };

/** Accounts that agreed to offers and news, and may be sent to. */
function consentFilter(a: Audience): Record<string, unknown> {
  const filter: Record<string, unknown> = {
    marketing_opt_in: true,
    deletedAt: null,
    isblocked: { $ne: true },
    category: a.audience === "customers" ? "user" : { $ne: "super-admin" },
  };
  if (a.city) {
    const rx = new RegExp(`^\\s*${escapeRegex(a.city)}\\s*$`, "i");
    filter.$or = [{ city: rx }, { city_name: rx }];
  }
  return filter;
}

/** An email address WHA may market to: confirmed by its owner. */
const EMAIL_OK = { email: { $type: "string", $ne: "" }, emailVerified: { $ne: null } };

async function ownerIds(): Promise<mongoose.Types.ObjectId[]> {
  return BusinessMember.distinct("user_id", { role: "owner", status: "active", user_id: { $type: "objectId" } });
}

/** How many people each chosen channel would reach now. Counts only. */
export async function audienceCounts(a: Audience & { channels: CampaignChannel[] }) {
  const filter = consentFilter(a);
  if (a.audience === "business_owners") filter._id = { $in: await ownerIds() };
  const wantsInbox = a.channels.includes("inbox_push");
  const wantsEmail = a.channels.includes("email");
  const [inbox, email, people] = await Promise.all([
    wantsInbox ? User.countDocuments(filter) : null,
    wantsEmail ? User.countDocuments({ ...filter, ...EMAIL_OK }) : null,
    User.countDocuments(wantsInbox ? filter : { ...filter, ...EMAIL_OK }),
  ]);
  let push: number | null = null;
  if (wantsInbox) {
    const holders = await PushToken.distinct("user_id");
    const inAudience = a.audience === "business_owners" ? new Set((filter._id as { $in: mongoose.Types.ObjectId[] }).$in.map(String)) : null;
    const ids = inAudience ? holders.filter((id: unknown) => inAudience.has(String(id))) : holders;
    push = ids.length ? await User.countDocuments({ ...filter, _id: { $in: ids } }) : 0;
  }
  return { people, inbox, push, email, limit: MAX_RECIPIENTS, over_limit: Math.max(0, people - MAX_RECIPIENTS) };
}

/** The console's tiles: who can be reached at all. */
export async function consentSummary() {
  const base = { deletedAt: null, isblocked: { $ne: true }, category: { $ne: "super-admin" } };
  const holders = await PushToken.distinct("user_id");
  const [push, email, unsubscribed] = await Promise.all([
    holders.length ? User.countDocuments({ ...base, marketing_opt_in: true, _id: { $in: holders } }) : 0,
    User.countDocuments({ ...base, marketing_opt_in: true, ...EMAIL_OK }),
    User.countDocuments({ ...base, marketing_opt_in: { $ne: true }, marketing_unsubscribed_at: { $type: "date" } }),
  ]);
  return { push_offers: push, email_opt_in: email, unsubscribed };
}

// ── The email ───────────────────────────────────────────────────────────────

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

type Message = { message_title: string; message_body: string; link: string | null };

/** The email's text and HTML, ending with who sent it and the unsubscribe link. */
export function campaignEmail(m: Message, userId: string) {
  const origin = apiOrigin();
  const link = m.link ? `${origin}${m.link}` : null;
  const stop = unsubscribeUrl(userId);
  const why = `You're getting this email because you chose to get offers and news from ${SENDER}.`;
  const text = [m.message_title, "", m.message_body, ...(link ? ["", link] : []), "", "--", `${SENDER} · ${origin}`, why, `Unsubscribe: ${stop}`].join("\n");
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:0 auto;padding:24px;color:#051E3A">
<h1 style="margin:0 0 12px;font-size:22px;line-height:1.3">${esc(m.message_title)}</h1>
<p style="margin:0 0 20px;font-size:16px;line-height:1.5;color:#33435A">${esc(m.message_body).replace(/\n/g, "<br>")}</p>
${link ? `<p style="margin:0 0 24px"><a href="${esc(link)}" style="display:inline-block;background:#051E3A;color:#ffffff;text-decoration:none;font-weight:bold;padding:12px 22px;border-radius:999px">Take a look</a></p>` : ""}
<hr style="border:none;border-top:1px solid #E8EDF5;margin:24px 0 16px">
<p style="margin:0 0 6px;font-size:12px;line-height:1.5;color:#5B6B82">Sent by ${esc(SENDER)} · <a href="${esc(origin)}" style="color:#5B6B82">${esc(origin.replace(/^https?:\/\//, ""))}</a></p>
<p style="margin:0;font-size:12px;line-height:1.5;color:#5B6B82">${esc(why)} <a href="${esc(stop)}" style="color:#5B6B82">Unsubscribe</a></p>
</div>`;
  return { subject: m.message_title, text, html };
}

async function sendEmail(to: string, m: Message, userId: string, subjectPrefix = ""): Promise<boolean> {
  try {
    const mail = campaignEmail(m, userId);
    const res = await sendSimpleMail(to, `${subjectPrefix}${mail.subject}`, mail.text, mail.html);
    return !!res?.success;
  } catch (err) {
    logger.error({ err }, "Failed to send a campaign email");
    return false;
  }
}

// ── Test send ───────────────────────────────────────────────────────────────

/** Send the message to the admin's own account only, marked as a test. */
export async function sendTest(m: Message & { channels: CampaignChannel[] }, admin: { adminId: string; email: string }) {
  const out: { inbox: boolean | null; push_devices: number | null; email: boolean | null; email_problem: string | null } = {
    inbox: null,
    push_devices: null,
    email: null,
    email_problem: null,
  };
  if (m.channels.includes("inbox_push")) {
    const title = `[Test] ${m.message_title}`;
    out.inbox = await saveToInbox({ user_id: admin.adminId }, { kind: "offer", title, body: m.message_body, href: m.link });
    out.push_devices = await PushToken.countDocuments({ user_id: admin.adminId });
    if (out.push_devices) {
      await sendPushToUser(admin.adminId, { title, body: m.message_body, data: { type: "offer", related_id: null, href: m.link ?? null } });
    }
  }
  if (m.channels.includes("email")) {
    out.email_problem = !admin.email ? "Your admin account has no email address." : emailProblem();
    out.email = out.email_problem ? false : await sendEmail(admin.email, m, admin.adminId, "[Test] ");
  }
  return out;
}

// ── Sending ─────────────────────────────────────────────────────────────────

type Counts = { targeted: number; inbox_sent: number; push_sent: number; emails_sent: number; skipped: number };
const NONE: Counts = { targeted: 0, inbox_sent: 0, push_sent: 0, emails_sent: 0, skipped: 0 };

type Recipient = { _id: mongoose.Types.ObjectId; email?: string; emailVerified?: Date | null };

async function sendToOne(c: any, u: Recipient, hasPush: boolean, into: Counts) {
  const id = String(u._id);
  let got = false;
  if (c.channels.includes("inbox_push")) {
    // notifyUser saves the notice, then pushes only if the person's "offers"
    // setting is still on. The key means a person never gets a campaign twice.
    const saved = await notifyUser(id, {
      kind: "offer",
      title: c.message_title,
      body: c.message_body,
      href: c.link ?? null,
      related_id: String(c._id),
      dedupe_key: `campaign:${c._id}:${id}`,
    });
    if (saved) {
      got = true;
      into.inbox_sent++;
      if (hasPush) into.push_sent++;
    }
  }
  if (c.channels.includes("email") && u.email && u.emailVerified) {
    if (await sendEmail(u.email, c, id)) {
      got = true;
      into.emails_sent++;
    }
  }
  into.targeted++;
  if (!got) into.skipped++;
}

export type RunResult = "sent" | "more" | "failed" | "not_due" | "lost";

/**
 * Send a campaign, or carry on sending it, for up to `budgetMs`. Only one run
 * at a time can take a campaign: "not_due" means another run has it, or it
 * isn't waiting to be sent. "more" means time ran out and the next run carries on.
 */
export async function runCampaign(campaignId: string, budgetMs: number): Promise<RunResult> {
  const deadline = Date.now() + budgetMs;
  const lock = randomUUID();
  const now = new Date();
  const c: any = await Campaign.findOneAndUpdate(
    {
      _id: campaignId,
      $or: [
        { status: "scheduled", scheduled_at: { $lte: now } },
        { status: "sending", $or: [{ locked_until: null }, { locked_until: { $lt: now } }] },
      ],
    },
    { $set: { status: "sending", lock_id: lock, locked_until: new Date(now.getTime() + LEASE_MS) }, $min: { started_at: now } },
    { returnDocument: "after" },
  ).lean();
  if (!c) return "not_due";

  const mine = { _id: c._id, status: "sending", lock_id: lock };
  const finish = (status: "sent" | "failed", error: string | null, extra: Partial<Counts> = {}) =>
    Campaign.updateOne(mine, {
      $set: { status, error, lock_id: null, locked_until: null, ...(status === "sent" ? { sent_at: new Date() } : {}) },
      ...(Object.keys(extra).length ? { $inc: Object.fromEntries(Object.entries(extra).map(([k, v]) => [`counts.${k}`, v])) } : {}),
    });

  try {
    if ((c.attempts ?? 0) >= MAX_ERRORS) {
      await finish("failed", `Sending stopped on an error ${MAX_ERRORS} times, so it was stopped. The counts show how far it got.${c.error ? ` Last error: ${String(c.error).slice(0, 160)}` : ""}`);
      return "failed";
    }
    const wantsEmail = c.channels.includes("email");
    const wantsInbox = c.channels.includes("inbox_push");
    if (wantsEmail) {
      const problem = emailProblem();
      if (problem) {
        await finish("failed", problem);
        return "failed";
      }
    }

    const filter = consentFilter(c);
    if (!wantsInbox) Object.assign(filter, EMAIL_OK);
    let cursor: mongoose.Types.ObjectId | null = c.cursor ?? null;
    let targeted: number = c.counts?.targeted ?? 0;

    for (;;) {
      if (Date.now() >= deadline) {
        // Out of time: let go, so the next run can carry on straight away.
        await Campaign.updateOne(mine, { $set: { lock_id: null, locked_until: null } });
        return "more";
      }
      const page: Recipient[] = await User.find({ ...filter, ...(cursor ? { _id: { $gt: cursor } } : {}) })
        .sort({ _id: 1 })
        .limit(BATCH)
        .select("email emailVerified")
        .lean<Recipient[]>();
      if (!page.length) {
        await finish("sent", null);
        return "sent";
      }
      const ids = page.map((u) => u._id);
      let people = page;
      if (c.audience === "business_owners") {
        const owners = new Set(
          (await BusinessMember.distinct("user_id", { role: "owner", status: "active", user_id: { $in: ids } })).map(String),
        );
        people = page.filter((u) => owners.has(String(u._id)));
      }
      const withPush = wantsInbox && people.length
        ? new Set((await PushToken.distinct("user_id", { user_id: { $in: people.map((u) => u._id) } })).map(String))
        : new Set<string>();

      for (let i = 0; i < people.length; i += GROUP) {
        if (targeted >= MAX_RECIPIENTS) break;
        const group = people.slice(i, Math.min(i + GROUP, i + MAX_RECIPIENTS - targeted));
        const counts = { ...NONE };
        await Promise.all(group.map((u) => sendToOne(c, u, withPush.has(String(u._id)), counts)));
        targeted += group.length;
        // Save where we got to. If another run has taken the campaign, stop.
        const saved = await Campaign.updateOne(mine, {
          $set: { cursor: group[group.length - 1]._id, locked_until: new Date(Date.now() + LEASE_MS) },
          $inc: Object.fromEntries(Object.entries(counts).map(([k, v]) => [`counts.${k}`, v])),
        });
        if (!saved.modifiedCount) return "lost";
        if (Date.now() >= deadline) break;
      }

      if (targeted >= MAX_RECIPIENTS) {
        // The limit: count who is left, and say so.
        const last = (await Campaign.findById(c._id).select("cursor").lean<any>())?.cursor ?? cursor;
        const restFilter: Record<string, unknown> = { ...filter, _id: { $gt: last } };
        if (c.audience === "business_owners") restFilter._id = { $gt: last, $in: await ownerIds() };
        const left = await User.countDocuments(restFilter);
        await finish(
          "sent",
          left ? `Stopped at the limit of ${MAX_RECIPIENTS.toLocaleString("en-AU")} people. ${left.toLocaleString("en-AU")} more were not sent to.` : null,
          left ? { skipped: left } : {},
        );
        return "sent";
      }
      if (Date.now() >= deadline) {
        await Campaign.updateOne(mine, { $set: { lock_id: null, locked_until: null } });
        return "more";
      }
      // The whole page is done (including accounts that weren't in the audience).
      cursor = ids[ids.length - 1];
      const moved = await Campaign.updateOne(mine, { $set: { cursor, locked_until: new Date(Date.now() + LEASE_MS) } });
      if (!moved.matchedCount) return "lost";
    }
  } catch (err: any) {
    // Left as "sending": the next run carries on from the saved place.
    logger.error({ err, campaign: String(c._id) }, "A campaign run stopped part-way");
    await Campaign.updateOne(mine, {
      $set: { lock_id: null, locked_until: null, error: `Stopped part-way and will carry on: ${String(err?.message ?? err).slice(0, 200)}` },
      $inc: { attempts: 1 },
    }).catch(() => null);
    return "more";
  }
}

/** Send the campaigns that are due, oldest first, within `budgetMs`. For the scheduled job. */
export async function sendDueCampaigns(budgetMs: number): Promise<{ due: number; sent: number; unfinished: number; failed: number }> {
  const deadline = Date.now() + budgetMs;
  const now = new Date();
  const due = await Campaign.find({
    $or: [
      { status: "scheduled", scheduled_at: { $lte: now } },
      { status: "sending", $or: [{ locked_until: null }, { locked_until: { $lt: now } }] },
    ],
  })
    .sort({ scheduled_at: 1 })
    .limit(10)
    .select("_id")
    .lean<{ _id: mongoose.Types.ObjectId }[]>();
  const out = { due: due.length, sent: 0, unfinished: 0, failed: 0 };
  for (const c of due) {
    const left = deadline - Date.now();
    if (left <= 1000) {
      out.unfinished++;
      continue;
    }
    const result = await runCampaign(String(c._id), left);
    if (result === "sent") out.sent++;
    else if (result === "failed") out.failed++;
    else if (result === "more") out.unfinished++;
  }
  return out;
}

// ── What the console shows ──────────────────────────────────────────────────

export function campaignView(c: any) {
  const iso = (d: unknown) => (d ? new Date(d as string).toISOString() : null);
  return {
    id: String(c._id),
    title: c.title as string,
    message_title: c.message_title as string,
    message_body: c.message_body as string,
    link: (c.link ?? null) as string | null,
    channels: (c.channels ?? []) as CampaignChannel[],
    audience: c.audience as CampaignAudience,
    city: (c.city ?? null) as string | null,
    status: c.status as string,
    scheduled_at: iso(c.scheduled_at),
    started_at: iso(c.started_at),
    sent_at: iso(c.sent_at),
    counts: {
      targeted: c.counts?.targeted ?? 0,
      inbox_sent: c.counts?.inbox_sent ?? 0,
      push_sent: c.counts?.push_sent ?? 0,
      emails_sent: c.counts?.emails_sent ?? 0,
      skipped: c.counts?.skipped ?? 0,
    },
    error: (c.error ?? null) as string | null,
    created_by: c.created_by_name || null,
    created_at: iso(c.created_at),
    updated_at: iso(c.updated_at),
  };
}

export type CampaignView = ReturnType<typeof campaignView>;
