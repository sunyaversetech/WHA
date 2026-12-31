import crypto from "crypto";
import CalendarFeed from "@/server/models/CalendarFeed.model";
import Booking from "@/server/models/Booking.model";
import Business from "@/server/models/Business.model";
import { EventTicketPurchase } from "@/server/models/EventTicketPurchase.model";
import "@/server/models/Service.model";
import "@/server/models/Employee.model";
import "@/server/models/Event.model";
import { isPublicOrigin } from "./appLinks";

// Calendar subscriptions: the feed address for a business or a person, and
// the .ics text behind it. One way only: WHA → their calendar app.

export type FeedKind = "business" | "user";

const PAST_DAYS = 30; // how far back a feed goes
const AHEAD_DAYS = 365;
const HIDDEN = ["cancelled", "no_show", "refunded"];

export type CalendarApp = "google" | "apple" | "outlook";
const APPS: CalendarApp[] = ["google", "apple", "outlook"];

// Subscribed apps read a feed again at least daily, so one that has been quiet
// this long has most likely been removed.
const CONNECTED_MS = 3 * 86_400_000;

/** Which calendar app is reading a feed, from its user agent. Only used to show "Connected". */
export function calendarApp(userAgent: string | null): CalendarApp | null {
  const ua = userAgent ?? "";
  if (/Google-Calendar/i.test(ua)) return "google";
  if (/Microsoft|Exchange|Outlook/i.test(ua)) return "outlook";
  if (/dataaccessd|CalendarAgent|iCal\//i.test(ua)) return "apple";
  return null;
}

const newToken = () => crypto.randomBytes(24).toString("base64url");

export async function currentFeed(kind: FeedKind, ownerId: string) {
  return CalendarFeed.findOne({ kind, owner_id: ownerId }).lean<any>();
}

/** The feed for this owner, made on first use. */
export async function ensureFeed(kind: FeedKind, ownerId: string, personId: string) {
  const existing = await currentFeed(kind, ownerId);
  if (existing) return existing;
  try {
    return (await CalendarFeed.create({ kind, owner_id: ownerId, token: newToken(), created_by: personId })).toObject();
  } catch (err: any) {
    // Two tabs opening the dialog at once: the other one won.
    if (err?.code === 11000) return currentFeed(kind, ownerId);
    throw err;
  }
}

/** A new address; the old one stops working at once. */
export async function resetFeed(kind: FeedKind, ownerId: string, personId: string) {
  return CalendarFeed.findOneAndUpdate(
    { kind, owner_id: ownerId },
    { $set: { token: newToken(), created_by: personId, last_read_at: null }, $unset: { read_by: "" } },
    { upsert: true, new: true, setDefaultsOnInsert: true },
  ).lean<any>();
}

export async function removeFeed(kind: FeedKind, ownerId: string) {
  await CalendarFeed.deleteOne({ kind, owner_id: ownerId });
}

/** The addresses each calendar app wants, for one feed. */
export function feedLinks(feed: { token: string; created_at?: Date; last_read_at?: Date | null; read_by?: Partial<Record<CalendarApp, Date | null>> }, origin: string, name: string) {
  const https = `${origin}/api/calendar/feed/${feed.token}.ics`;
  const webcal = https.replace(/^https?:\/\//, "webcal://");
  return {
    ics_url: https,
    webcal_url: webcal,
    google_url: `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal)}`,
    outlook_url: `https://outlook.live.com/calendar/0/addfromweb?url=${encodeURIComponent(https)}&name=${encodeURIComponent(name)}`,
    /** False on a developer's machine: Google and Outlook fetch the address from their own servers. */
    reachable: isPublicOrigin(origin),
    created_at: feed.created_at ?? null,
    last_read_at: feed.last_read_at ?? null,
    /** The apps that have read this address lately. */
    connected: APPS.filter((app) => {
      const at = feed.read_by?.[app];
      return !!at && Date.now() - new Date(at).getTime() < CONNECTED_MS;
    }),
  };
}

// ---------------------------------------------------------------- .ics text

export type FeedEvent = {
  uid: string;
  start: Date;
  end: Date;
  /** An all-day event: `start` and `end` are dates, end exclusive. */
  allDay?: boolean;
  summary: string;
  description?: string;
  location?: string;
  url?: string;
  tentative?: boolean;
  stamp?: Date;
};

const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
const utc = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
const day = (d: Date) => d.toISOString().slice(0, 10).replace(/-/g, "");

/** Lines are at most 75 bytes; longer ones continue on the next line after a space. */
function fold(line: string): string {
  const bytes = Buffer.from(line, "utf8");
  if (bytes.length <= 75) return line;
  const parts: string[] = [];
  let rest = line;
  let limit = 75;
  while (Buffer.byteLength(rest, "utf8") > limit) {
    let cut = Math.min(rest.length, limit);
    while (Buffer.byteLength(rest.slice(0, cut), "utf8") > limit) cut--;
    parts.push(rest.slice(0, cut));
    rest = rest.slice(cut);
    limit = 74; // the leading space counts
  }
  parts.push(rest);
  return parts.join("\r\n ");
}

export function buildIcs(name: string, events: FeedEvent[]): string {
  const now = new Date();
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//WHA//Calendar feed//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${esc(name)}`,
    "REFRESH-INTERVAL;VALUE=DURATION:PT30M",
    "X-PUBLISHED-TTL:PT30M",
  ];
  for (const e of events) {
    lines.push("BEGIN:VEVENT", `UID:${e.uid}`, `DTSTAMP:${utc(e.stamp ?? now)}`);
    if (e.allDay) lines.push(`DTSTART;VALUE=DATE:${day(e.start)}`, `DTEND;VALUE=DATE:${day(e.end)}`);
    else lines.push(`DTSTART:${utc(e.start)}`, `DTEND:${utc(e.end)}`);
    lines.push(`SUMMARY:${esc(e.summary)}`);
    if (e.description) lines.push(`DESCRIPTION:${esc(e.description)}`);
    if (e.location) lines.push(`LOCATION:${esc(e.location)}`);
    if (e.url) lines.push(`URL:${e.url}`);
    lines.push(`STATUS:${e.tentative ? "TENTATIVE" : "CONFIRMED"}`, "END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}

// ---------------------------------------------------------------- what goes in

const windowOf = () => {
  const now = Date.now();
  return { $gte: new Date(now - PAST_DAYS * 86_400_000), $lte: new Date(now + AHEAD_DAYS * 86_400_000) };
};

const money = (n: unknown) => (typeof n === "number" ? `A$${n.toFixed(2)}` : "");

/** A business's bookings, for the people who run it. */
export async function businessFeed(businessId: string, origin: string): Promise<{ name: string; events: FeedEvent[] }> {
  const [business, bookings] = await Promise.all([
    Business.findById(businessId).select("business_name location").lean<any>(),
    Booking.find({ business_id: businessId, start_time: windowOf(), status: { $nin: HIDDEN } })
      .select("start_time end_time status notes total_price inventory_quantity customer_name client user_id service_id employee_id updated_at")
      .populate("service_id", "name")
      .populate("employee_id", "full_name")
      .populate("user_id", "name")
      .sort({ start_time: 1 })
      .limit(2000)
      .lean<any[]>(),
  ]);
  const events = bookings.map((b): FeedEvent => {
    const customer = b.user_id?.name || b.client?.name || b.customer_name || "Guest";
    const service = b.service_id?.name || "Booking";
    const details = [
      b.employee_id?.full_name ? `With: ${b.employee_id.full_name}` : "",
      b.inventory_quantity > 1 ? `Quantity: ${b.inventory_quantity}` : "",
      money(b.total_price) ? `Price: ${money(b.total_price)}` : "",
      b.status === "pending" ? "Status: waiting for you to confirm" : "",
      b.notes ? `Notes: ${b.notes}` : "",
      `Open in WHA: ${origin}/dashboard/calendar`,
    ].filter(Boolean);
    return {
      uid: `booking-${b._id}@whaustralia.com`,
      start: new Date(b.start_time),
      end: new Date(b.end_time),
      summary: `${customer} · ${service}`,
      description: details.join("\n"),
      location: business?.location || undefined,
      tentative: b.status === "pending",
      stamp: b.updated_at ? new Date(b.updated_at) : undefined,
    };
  });
  return { name: `${business?.business_name ?? "WHA"} bookings`, events };
}

/** A person's own bookings and event tickets. */
export async function userFeed(userId: string, origin: string): Promise<{ name: string; events: FeedEvent[] }> {
  const [bookings, tickets] = await Promise.all([
    Booking.find({ user_id: userId, start_time: windowOf(), status: { $nin: HIDDEN } })
      .select("business_id start_time end_time status service_id employee_id updated_at")
      .populate("service_id", "name")
      .populate("employee_id", "full_name")
      .sort({ start_time: 1 })
      .limit(1000)
      .lean<any[]>(),
    (EventTicketPurchase as any).find({ user: userId, status: { $ne: "refunded" } })
      .select("event items")
      .populate("event", "title slug dateRange startTime endTime location venue")
      .limit(500)
      .lean(),
  ]);

  const businessIds = [...new Set((bookings as any[]).map((b) => String(b.business_id)).filter((id: string) => /^[a-f0-9]{24}$/i.test(id)))];
  const businesses = businessIds.length
    ? await Business.find({ _id: { $in: businessIds } }).select("business_name location slug").lean<any[]>()
    : [];
  const byId = new Map(businesses.map((b) => [String(b._id), b]));

  const events: FeedEvent[] = (bookings as any[]).map((b) => {
    const biz = byId.get(String(b.business_id));
    const service = b.service_id?.name || "Booking";
    return {
      uid: `my-booking-${b._id}@whaustralia.com`,
      start: new Date(b.start_time),
      end: new Date(b.end_time),
      summary: biz?.business_name ? `${service} at ${biz.business_name}` : service,
      description: [
        b.employee_id?.full_name ? `With: ${b.employee_id.full_name}` : "",
        b.status === "pending" ? "Status: waiting for the business to confirm" : "",
        `Manage this booking: ${origin}/dashboard/my-bookings`,
      ]
        .filter(Boolean)
        .join("\n"),
      location: biz?.location || undefined,
      tentative: b.status === "pending",
      stamp: b.updated_at ? new Date(b.updated_at) : undefined,
    };
  });

  // Events carry a date ("YYYY-MM-DD") and a wall-clock time with no time zone,
  // so they go in as all-day entries with the time in the notes.
  const cutoff = new Date(Date.now() - PAST_DAYS * 86_400_000).toISOString().slice(0, 10);
  for (const t of tickets) {
    const ev = t.event;
    const from = typeof ev?.dateRange?.from === "string" ? ev.dateRange.from.slice(0, 10) : "";
    if (!ev || !/^\d{4}-\d{2}-\d{2}$/.test(from)) continue;
    const to = /^\d{4}-\d{2}-\d{2}/.test(ev.dateRange?.to ?? "") ? ev.dateRange.to.slice(0, 10) : from;
    if (to < cutoff) continue;
    const end = new Date(`${to >= from ? to : from}T00:00:00Z`);
    end.setUTCDate(end.getUTCDate() + 1);
    const count = (t.items ?? []).reduce((n: number, i: any) => n + (i.quantity || 0), 0);
    events.push({
      uid: `ticket-${t._id}@whaustralia.com`,
      start: new Date(`${from}T00:00:00Z`),
      end,
      allDay: true,
      summary: ev.title || "Event",
      description: [
        ev.startTime ? `Starts: ${ev.startTime}${ev.endTime ? ` – ${ev.endTime}` : ""}` : "",
        count ? `Tickets: ${count}` : "",
        `Your tickets: ${origin}/dashboard/my-bookings`,
      ]
        .filter(Boolean)
        .join("\n"),
      location: ev.venue || ev.location || undefined,
      url: ev.slug ? `${origin}/events/${ev.slug}` : undefined,
    });
  }
  return { name: "My WHA bookings", events };
}

/** Find a feed by its token and note that a calendar app read it. */
export async function feedByToken(token: string, userAgent: string | null) {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return null;
  const now = new Date();
  const app = calendarApp(userAgent);
  return CalendarFeed.findOneAndUpdate({ token }, { $set: { last_read_at: now, ...(app ? { [`read_by.${app}`]: now } : {}) } }, { timestamps: false }).lean<any>();
}
