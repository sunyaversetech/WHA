import mongoose from "mongoose";
import AppNotification from "@/server/models/AppNotification.model";
import Notification from "@/server/models/Notification.model";
import User from "@/server/models/Auth.model";
import type { MemberRole } from "@/server/models/BusinessMember.model";
import { sendPushToUser } from "./push";
import { pushToBusinessTeam } from "./businessNotify";
import logger from "@/lib/logger";

// The app's notifications: each one is saved to an inbox (a person's, or a
// business's shared by its team) and pushed to devices. A person's push
// settings decide which kinds reach their phone; the inbox always gets them.

export const NOTIFICATION_PREFS = ["booking_updates", "reminders", "messages", "saved_updates", "weekly_picks", "offers"] as const;
export type NotificationPref = (typeof NOTIFICATION_PREFS)[number];

/** As the app's settings screen starts. "offers" is the account's marketing_opt_in. */
export const PREF_DEFAULTS: Record<NotificationPref, boolean> = {
  booking_updates: true,
  reminders: true,
  messages: true,
  saved_updates: true,
  weekly_picks: false,
  offers: false,
};

type KindInfo = { icon: string; pref?: NotificationPref; staff?: boolean };

/** Every kind, its app icon and (for a person) the setting that controls its push. */
export const NOTIFICATION_KINDS: Record<string, KindInfo> = {
  // A person's
  booking_confirmed: { icon: "check", pref: "booking_updates" },
  booking_requested: { icon: "calendar", pref: "booking_updates" },
  booking_declined: { icon: "calendar", pref: "booking_updates" },
  booking_moved: { icon: "reschedule", pref: "booking_updates" },
  booking_cancelled: { icon: "calendar", pref: "booking_updates" },
  event_changed: { icon: "calendar", pref: "booking_updates" },
  booking_reminder: { icon: "calendar", pref: "reminders" },
  event_reminder: { icon: "ticket", pref: "reminders" },
  tickets_on_sale: { icon: "ticket", pref: "reminders" },
  review_prompt: { icon: "star", pref: "reminders" },
  deal_ending: { icon: "tag", pref: "reminders" },
  points_landed: { icon: "points", pref: "booking_updates" },
  business_message: { icon: "chat", pref: "messages" },
  review_reply: { icon: "chat", pref: "messages" },
  waitlist_open: { icon: "ticket", pref: "saved_updates" },
  new_event_followed: { icon: "ticket", pref: "saved_updates" },
  saved_update: { icon: "flame", pref: "saved_updates" },
  weekly_picks: { icon: "sparkles", pref: "weekly_picks" },
  offer: { icon: "megaphone", pref: "offers" },
  // A business's (staff see the ones marked staff)
  new_booking: { icon: "calendar", staff: true },
  booking_request: { icon: "calendar", staff: true },
  customer_cancelled: { icon: "calendar", staff: true },
  customer_moved: { icon: "reschedule", staff: true },
  deal_redeemed: { icon: "tag", staff: true },
  new_review: { icon: "star", staff: true },
  tickets_sold: { icon: "ticket", staff: true },
  payout_sent: { icon: "cash" },
  page_stats: { icon: "chart" },
  setup_prompt: { icon: "check" },
  business_review: { icon: "verified" },
  team: { icon: "users" },
};

/** Kinds a staff member sees in their business's inbox. */
export const STAFF_KINDS = Object.keys(NOTIFICATION_KINDS).filter((k) => NOTIFICATION_KINDS[k].staff);

export function prefsOf(user: { notification_prefs?: Partial<Record<NotificationPref, boolean>> | null; marketing_opt_in?: boolean } | null) {
  const saved = user?.notification_prefs ?? {};
  const out = { ...PREF_DEFAULTS };
  for (const k of NOTIFICATION_PREFS) {
    if (k === "offers") continue;
    if (typeof saved[k] === "boolean") out[k] = saved[k] as boolean;
  }
  out.offers = !!user?.marketing_opt_in;
  return out;
}

export type NoticeInput = {
  kind: string;
  title: string;
  body: string;
  href?: string | null;
  related_id?: string | null;
  /** Saved once: a second notice with the same key is dropped. */
  dedupe_key?: string | null;
};

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

function rowFor(n: NoticeInput) {
  return {
    kind: n.kind,
    title: clip(n.title, 140),
    body: clip(n.body, 400),
    href: n.href ?? null,
    related_id: n.related_id ?? null,
    dedupe_key: n.dedupe_key ?? null,
  };
}

const isDuplicate = (err: any) => err?.code === 11000;

/**
 * Save a notice to a person's inbox and push it if their settings allow.
 * Returns false when it was a duplicate or failed. Never throws.
 */
export async function notifyUser(userId: string, n: NoticeInput): Promise<boolean> {
  try {
    const doc = await AppNotification.create({ ...rowFor(n), user_id: new mongoose.Types.ObjectId(userId) });
    const pref = NOTIFICATION_KINDS[n.kind]?.pref;
    if (pref) {
      const user: any = await User.findById(userId).select("notification_prefs marketing_opt_in deletedAt").lean();
      if (!user || user.deletedAt || !prefsOf(user)[pref]) return true;
    }
    await sendPushToUser(userId, {
      title: doc.title,
      body: doc.body,
      data: { type: n.kind, related_id: n.related_id ?? null, href: n.href ?? null, notification_id: String(doc._id) },
    });
    return true;
  } catch (err) {
    if (!isDuplicate(err)) logger.error({ err, userId, kind: n.kind }, "Failed to notify user");
    return false;
  }
}

/** Save a notice to an inbox without a push (the caller pushes its own way). Never throws. */
export async function saveToInbox(owner: { user_id: string } | { business_id: string }, n: NoticeInput): Promise<boolean> {
  try {
    const who = "user_id" in owner ? { user_id: new mongoose.Types.ObjectId(owner.user_id) } : { business_id: String(owner.business_id) };
    await AppNotification.create({ ...rowFor(n), ...who });
    return true;
  } catch (err) {
    if (!isDuplicate(err)) logger.error({ err, kind: n.kind }, "Failed to save notice");
    return false;
  }
}

/** Save a notice to a business's inbox and push it to its team. Never throws. */
export async function notifyBusiness(businessId: string, n: NoticeInput, roles?: MemberRole[]): Promise<boolean> {
  try {
    const doc = await AppNotification.create({ ...rowFor(n), business_id: String(businessId) });
    await pushToBusinessTeam(
      String(businessId),
      {
        title: doc.title,
        body: doc.body,
        data: {
          type: n.kind,
          related_id: n.related_id ?? null,
          href: n.href ?? null,
          business_id: String(businessId),
          notification_id: String(doc._id),
        },
      },
      roles,
    );
    return true;
  } catch (err) {
    if (!isDuplicate(err)) logger.error({ err, businessId, kind: n.kind }, "Failed to notify business");
    return false;
  }
}

// ── Reading an inbox ────────────────────────────────────────────────────────

export type NotificationView = {
  id: string;
  kind: string;
  icon: string;
  title: string;
  body: string;
  href: string | null;
  related_id: string | null;
  created_at: string;
  read: boolean;
};

function appView(d: any): NotificationView {
  return {
    id: String(d._id),
    kind: d.kind,
    icon: NOTIFICATION_KINDS[d.kind]?.icon ?? "bell",
    title: d.title,
    body: d.body,
    href: d.href ?? null,
    related_id: d.related_id ?? null,
    created_at: new Date(d.created_at).toISOString(),
    read: !!d.read_at,
  };
}

/** The website's business notices, in the app's terms. */
const LEGACY_KIND: Record<string, { kind: string; href: string }> = {
  appointment: { kind: "new_booking", href: "/bookings" },
  review: { kind: "new_review", href: "/biz/reviews" },
};

function legacyView(d: any): NotificationView {
  const m = LEGACY_KIND[d.type] ?? { kind: d.type, href: null };
  return {
    id: String(d._id),
    kind: m.kind,
    icon: NOTIFICATION_KINDS[m.kind]?.icon ?? "bell",
    title: d.title,
    body: d.body,
    href: m.href,
    related_id: d.related_id ? String(d.related_id) : null,
    created_at: new Date(d.created_at).toISOString(),
    read: !!d.is_read,
  };
}

export type InboxOwner = { user_id: string } | { business_id: string; staff?: boolean };

/** "<ms>_<id>" of the last item shown; the next page starts after it. */
export function parseCursor(raw: string | null): { at: Date; id: string } | null | "invalid" {
  if (!raw) return null;
  const m = /^(\d{1,15})_([a-f0-9]{24})$/.exec(raw);
  if (!m) return "invalid";
  return { at: new Date(Number(m[1])), id: m[2] };
}

const cursorOf = (v: NotificationView) => `${Date.parse(v.created_at)}_${v.id}`;

function before(cursor: { at: Date; id: string } | null) {
  if (!cursor) return {};
  const id = new mongoose.Types.ObjectId(cursor.id);
  return { $or: [{ created_at: { $lt: cursor.at } }, { created_at: cursor.at, _id: { $lt: id } }] };
}

function ownerFilter(owner: InboxOwner) {
  if ("user_id" in owner) return { user_id: new mongoose.Types.ObjectId(owner.user_id) };
  return owner.staff ? { business_id: owner.business_id, kind: { $in: STAFF_KINDS } } : { business_id: owner.business_id };
}

export async function listInbox(owner: InboxOwner, cursor: { at: Date; id: string } | null, limit: number) {
  const sort = { created_at: -1, _id: -1 } as const;
  const own = await AppNotification.find({ ...ownerFilter(owner), ...before(cursor) })
    .sort(sort)
    .limit(limit + 1)
    .lean<any[]>();
  let items = own.map(appView);
  if ("business_id" in owner) {
    // Legacy kinds are all ones staff may see.
    const legacy = await Notification.find({ business_id: owner.business_id, ...before(cursor) })
      .sort(sort)
      .limit(limit + 1)
      .lean<any[]>();
    items = items
      .concat(legacy.map(legacyView))
      .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at) || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0));
  }
  const page = items.slice(0, limit);
  return { items: page, next_cursor: items.length > limit ? cursorOf(page[page.length - 1]) : null };
}

export async function unreadCount(owner: InboxOwner): Promise<number> {
  const own = await AppNotification.countDocuments({ ...ownerFilter(owner), read_at: null });
  if (!("business_id" in owner)) return own;
  return own + (await Notification.countDocuments({ business_id: owner.business_id, is_read: false }));
}

/** Mark some (ids) or all of an inbox read. */
export async function markRead(owner: InboxOwner, ids: string[] | "all"): Promise<void> {
  const now = new Date();
  const pick = ids === "all" ? {} : { _id: { $in: ids.map((i) => new mongoose.Types.ObjectId(i)) } };
  await AppNotification.updateMany({ ...ownerFilter(owner), ...pick, read_at: null }, { $set: { read_at: now } });
  if ("business_id" in owner) {
    await Notification.updateMany({ business_id: owner.business_id, ...pick, is_read: false }, { $set: { is_read: true } });
  }
}
