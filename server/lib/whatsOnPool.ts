import mongoose from "mongoose";
import Event from "@/server/models/Event.model";
import Business from "@/server/models/Business.model";
import { Deal } from "@/server/models/DealSchema.model";
import { Service } from "@/server/models/Service.model";
import Favorite from "@/server/models/Favroite.model";
import Booking from "@/server/models/Booking.model";
import { EventTicketPurchase } from "@/server/models/EventTicketPurchase.model";
import { Review } from "@/server/models/Review.model";
import { DEAD_BOOKING_STATUSES } from "./availableSlots";
import { escapeRegex, isPaused, isPubliclyVisible, withPublicVisibility } from "./businessSetup";
import {
  businessCategories,
  categoryLabel,
  displayType,
  eventCategory,
  type FeedCategoryKey,
} from "./feedCategories";
import {
  addDays,
  ANY_HORIZON_DAYS,
  auTimeZone,
  dayStart,
  endsText,
  eventWindow,
  fmtDay,
  fmtTime,
  localDate,
} from "./feedTime";
import { cityCoords, type FeedQuery } from "./whatsOnQuery";

// The What's On feed's raw material: events, businesses ("services" in the
// app) and deals near a place, each turned into a card with live signals
// worked out from real activity: tickets sold and left, saves this week,
// bookings made today, reviews, deals and when a business went live.

const DAY_MS = 86_400_000;
const POOL_LIMIT = 500;
export const NEW_DAYS = 30;

export type Signal = { kind: "live" | "hot" | "info"; code: string; text: string };
export type Line = { code: string; text: string };

export type EventCard = {
  kind: "event";
  id: string;
  slug: string | null;
  title: string;
  image: string | null;
  category: FeedCategoryKey;
  category_label: string;
  type: string;
  starts_at: string;
  ends_at: string;
  timezone: string;
  local_date: string;
  local_time: string | null;
  end_date: string;
  all_day: boolean;
  time_text: string;
  place: string | null;
  area: string | null;
  location_tba: boolean;
  lat: number | null;
  lng: number | null;
  distance_km: number | null;
  ticketing: "paid" | "registration" | "external" | "free";
  price_from: number | null;
  free: boolean;
  in_app: boolean;
  ticket_link: string | null;
  organiser: { id: string; name: string; slug: string | null } | null;
  sponsored: boolean;
  stats: { going: number | null; tickets_left: number | null; saves_week: number; sold_week: number };
  signal: Signal;
  signal2: Line | null;
};

export type DealSummary = {
  id: string;
  title: string;
  text: string;
  discount_percentage: number | null;
  ends_at: string;
};

export type ServiceCard = {
  kind: "service";
  id: string;
  slug: string | null;
  title: string;
  image: string | null;
  category: FeedCategoryKey;
  category_label: string;
  categories: FeedCategoryKey[];
  type: string;
  meta: string;
  area: string | null;
  mode: "venue" | "mobile";
  comes_to_you: boolean;
  lat: number | null;
  lng: number | null;
  distance_km: number | null;
  rating: number | null;
  reviews: number;
  price_from: number | null;
  listed: boolean;
  booking_link: string | null;
  in_app: boolean;
  paused: boolean;
  is_new: boolean;
  went_live_at: string | null;
  sponsored: boolean;
  deal: DealSummary | null;
  stats: { bookings_today: number; saves_week: number };
  signal: Signal;
  signal2: Line | null;
};

export type DealCard = {
  kind: "deal";
  id: string;
  slug: string | null;
  title: string;
  image: string | null;
  business: { id: string; name: string; slug: string | null; image: string | null };
  area: string | null;
  distance_km: number | null;
  discount_percentage: number | null;
  price: number | null;
  big: string;
  small: string;
  valid_till: string;
  ends_text: string;
  remaining: number;
};

export type PoolEvent = { card: EventCard; cats: FeedCategoryKey[]; start: number; end: number; created: number; text: string };
export type PoolService = { card: ServiceCard; cats: FeedCategoryKey[]; pause: any; text: string };
export type Pool = { events: PoolEvent[]; services: PoolService[]; deals: DealCard[] };

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

function km(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const r = Math.PI / 180;
  const dLat = (lat2 - lat1) * r;
  const dLng = (lng2 - lng1) * r;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(x));
}

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const round1 = (v: number) => Math.round(v * 10) / 10;
const titleCase = (s: string) => s.replace(/\b\w/g, (c) => c.toUpperCase());
const nameSlug = (name: string | null | undefined) => (name ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
const plural = (n: number, one: string, many = one + "s") => `${n} ${n === 1 ? one : many}`;
const money = (n: number) => (Number.isInteger(n) ? `A$${n}` : `A$${n.toFixed(2)}`);

function point(doc: any): { lat: number; lng: number } | null {
  const lat = num(doc.latitude);
  const lng = num(doc.longitude);
  return lat != null && lng != null && !(lat === 0 && lng === 0) ? { lat, lng } : null;
}

/** Text a search runs over, in lower case. */
function searchText(parts: (string | null | undefined)[]): string {
  return parts.filter(Boolean).join(" ").toLowerCase();
}

// ---------------------------------------------------------------------------
// Loading
// ---------------------------------------------------------------------------

export type Where = { near: FeedQuery } | { ids: string[] };

function box(q: FeedQuery) {
  const dLat = q.radius_km / 111;
  const dLng = q.radius_km / (111 * Math.cos((q.lat * Math.PI) / 180));
  return {
    latitude: { $gte: q.lat - dLat, $lte: q.lat + dLat },
    longitude: { $gte: q.lng - dLng, $lte: q.lng + dLng },
  };
}

function cityMatch(city: string, fields: string[]) {
  const re = { $regex: `^\\s*${escapeRegex(city)}\\s*$`, $options: "i" };
  return { $or: fields.map((f) => ({ [f]: re })) };
}

const EVENT_FIELDS =
  "title slug image dateRange date startTime endTime venue location location_tba city city_name latitude longitude " +
  "category category_name price_category ticket_link ticket_price options.name options.price options.capacity " +
  "options.sold options.held options.release_date options.close_date registration_capacity registration_sold " +
  "sold_quantity max_quantity show_remaining_tickets user isSponsor createdAt";

export async function loadEventDocs(where: Where, now: Date, tz: string): Promise<any[]> {
  const ids = "ids" in where ? where.ids.filter((id) => mongoose.isValidObjectId(id)) : null;
  if (ids && !ids.length) return [];
  const today = localDate(now, tz);
  // Stored dates are "YYYY-MM-DD" or ISO strings (Sydney midnight in UTC), so a
  // day of slack either side keeps every candidate; exact times are checked later.
  const filter: any = {
    archived: { $ne: true },
    "dateRange.from": { $lte: addDays(today, ANY_HORIZON_DAYS + 1) },
    $and: [{ $or: [{ "dateRange.to": { $gte: addDays(today, -2) } }, { "dateRange.from": { $gte: addDays(today, -2) } }] }],
  };
  if (ids) filter._id = { $in: ids };
  else {
    const q = (where as { near: FeedQuery }).near;
    filter.$and.push({
      $or: [
        box(q),
        ...(q.city ? [{ $and: [{ latitude: null }, cityMatch(q.city, ["city", "city_name"])] }] : []),
      ],
    });
  }
  return Event.find(filter).select(EVENT_FIELDS).sort({ "dateRange.from": 1 }).limit(POOL_LIMIT).lean<any[]>();
}

const BUSINESS_FIELDS =
  "business_name slug image venue_images city city_name location latitude longitude mode categories business_category " +
  "booking_model booking_link pause service_area status verification went_live_at isSponsor createdAt";

export async function loadBusinessDocs(where: Where): Promise<any[]> {
  const ids = "ids" in where ? where.ids.filter((id) => mongoose.isValidObjectId(id)) : null;
  if (ids && !ids.length) return [];
  const base: any = { isblocked: { $ne: true }, deletedAt: null };
  if (ids) base._id = { $in: ids };
  else {
    const q = (where as { near: FeedQuery }).near;
    base.$or = [
      box(q),
      ...(q.city
        ? [{ $and: [{ latitude: null }, cityMatch(q.city, ["city", "city_name", "service_area.base_city"])] }]
        : []),
    ];
  }
  return Business.find(withPublicVisibility(base)).select(BUSINESS_FIELDS).limit(POOL_LIMIT).lean<any[]>();
}

// ---------------------------------------------------------------------------
// Activity
// ---------------------------------------------------------------------------

async function savesThisWeek(ids: mongoose.Types.ObjectId[], now: Date): Promise<Map<string, number>> {
  if (!ids.length) return new Map();
  const rows = await Favorite.aggregate([
    { $match: { item_id: { $in: ids }, createdAt: { $gte: new Date(now.getTime() - 7 * DAY_MS) } } },
    { $group: { _id: "$item_id", n: { $sum: 1 } } },
  ]);
  return new Map(rows.map((r: any) => [String(r._id), r.n]));
}

async function ticketsThisWeek(ids: mongoose.Types.ObjectId[], now: Date): Promise<Map<string, number>> {
  if (!ids.length) return new Map();
  const rows = await EventTicketPurchase.aggregate([
    { $match: { event: { $in: ids }, createdAt: { $gte: new Date(now.getTime() - 7 * DAY_MS) } } },
    { $unwind: "$items" },
    { $group: { _id: "$event", n: { $sum: "$items.quantity" } } },
  ]);
  return new Map(rows.map((r: any) => [String(r._id), r.n]));
}

async function bookingsToday(ids: string[], since: Date): Promise<Map<string, number>> {
  if (!ids.length) return new Map();
  const rows = await Booking.aggregate([
    { $match: { business_id: { $in: ids }, created_at: { $gte: since }, status: { $nin: DEAD_BOOKING_STATUSES } } },
    { $group: { _id: "$business_id", n: { $sum: 1 } } },
  ]);
  return new Map(rows.map((r: any) => [String(r._id), r.n]));
}

/** Average rating and count per business. Older reviews are keyed by a name slug, newer by id. */
async function ratings(docs: any[]): Promise<Map<string, { avg: number; n: number }>> {
  if (!docs.length) return new Map();
  const owner = new Map<string, string>();
  for (const b of docs) {
    const id = String(b._id);
    owner.set(id, id);
    if (b.slug) owner.set(b.slug, id);
    const s = nameSlug(b.business_name);
    if (s) owner.set(s, id);
  }
  const rows = await Review.aggregate([
    { $match: { business_id: { $in: [...owner.keys()] }, hidden: { $ne: true } } },
    { $group: { _id: "$business_id", sum: { $sum: "$rating" }, n: { $sum: 1 } } },
  ]);
  const acc = new Map<string, { sum: number; n: number }>();
  for (const r of rows) {
    const id = owner.get(String(r._id));
    if (!id) continue;
    const a = acc.get(id) ?? { sum: 0, n: 0 };
    a.sum += r.sum;
    a.n += r.n;
    acc.set(id, a);
  }
  return new Map([...acc].map(([id, a]) => [id, { avg: Math.round((a.sum / a.n) * 10) / 10, n: a.n }]));
}

/** Active services per business: how many, and the lowest fixed or "from" price. */
async function servicesSummary(ids: string[]): Promise<Map<string, { count: number; from: number | null }>> {
  if (!ids.length) return new Map();
  const rows = await Service.aggregate([
    { $match: { business_id: { $in: ids }, is_active: { $ne: false } } },
    {
      $group: {
        _id: "$business_id",
        count: { $sum: 1 },
        from: { $min: { $cond: [{ $in: ["$price_type", ["Fixed", "From"]] }, "$base_price", null] } },
        free: { $max: { $cond: [{ $eq: ["$price_type", "Free"] }, 1, 0] } },
      },
    },
  ]);
  return new Map(rows.map((r: any) => [String(r._id), { count: r.count, from: r.free ? 0 : num(r.from) }]));
}

// ---------------------------------------------------------------------------
// Events
// ---------------------------------------------------------------------------

function onSale(o: any, today: string) {
  return !(o.close_date && String(o.close_date) < today);
}

function ticketFacts(e: any, today: string) {
  const pc = e.price_category;
  const options: any[] = Array.isArray(e.options) ? e.options : [];
  const live = options.filter((o) => onSale(o, today));
  let going: number | null = null;
  let left: number | null = null;
  let price: number | null = null;
  let ticketing: EventCard["ticketing"];
  if (pc === "paid") {
    ticketing = "paid";
    going = options.length ? options.reduce((s, o) => s + (o.sold || 0), 0) : e.sold_quantity || 0;
    const prices = (live.length ? live : options).map((o) => num(o.price)).filter((p): p is number => p != null);
    price = prices.length ? Math.min(...prices) : num(e.ticket_price);
    if (live.length && live.every((o) => num(o.capacity) != null)) {
      left = live.reduce((s, o) => s + Math.max(0, o.capacity - (o.sold || 0) - (o.held || 0)), 0);
    } else if (!options.length && num(e.max_quantity) != null) {
      left = Math.max(0, e.max_quantity - (e.sold_quantity || 0));
    }
  } else if (pc === "registration") {
    ticketing = "registration";
    going = e.registration_sold || 0;
    price = 0;
    if (num(e.registration_capacity) != null) left = Math.max(0, e.registration_capacity - (e.registration_sold || 0));
  } else if (pc === "external") {
    ticketing = "external";
    price = num(e.ticket_price);
  } else {
    ticketing = "free";
    price = 0;
  }
  if (e.show_remaining_tickets === false) left = null;
  return { ticketing, going, left, price };
}

function eventSignals(
  c: Pick<EventCard, "ticketing" | "free" | "stats">,
  w: { start: Date; end: Date; allDay: boolean; date: string; endDate: string },
  created: number,
  now: Date,
  tz: string,
): { signal: Signal; signal2: Line | null } {
  const { going, tickets_left: left, saves_week, sold_week } = c.stats;
  const live = w.start <= now && now < w.end;
  const mins = (w.start.getTime() - now.getTime()) / 60000;
  let signal: Signal;
  if (live) signal = { kind: "live", code: "happening_now", text: "Happening now" };
  else if (mins > 0 && mins <= 180 && !w.allDay)
    signal = { kind: "live", code: "starts_soon", text: `Starts in ${mins < 60 ? `${Math.max(1, Math.round(mins))} min` : `${Math.round(mins / 60)} hr`}` };
  else if (left === 0) signal = { kind: "hot", code: "sold_out", text: c.ticketing === "registration" ? "Fully booked" : "Sold out" };
  else if (left != null && left <= 10) signal = { kind: "hot", code: "few_left", text: `Only ${plural(left, c.ticketing === "registration" ? "spot" : "ticket")} left` };
  else if (going != null && going >= 5) signal = { kind: "info", code: "going", text: `${going} going` };
  else if (now.getTime() - created < 7 * DAY_MS) signal = { kind: "info", code: "just_announced", text: "Just announced" };
  else if (c.ticketing === "registration") signal = { kind: "info", code: "free_registration", text: "Free · register to save a spot" };
  else if (c.free) signal = { kind: "info", code: "free", text: "Free entry" };
  else if (c.ticketing === "external") signal = { kind: "info", code: "tickets_elsewhere", text: "Tickets from the organiser" };
  else signal = { kind: "info", code: "on_sale", text: "Tickets on sale" };

  let signal2: Line | null = null;
  if (live) {
    const until = w.allDay || w.endDate !== localDate(now, tz) ? fmtDay(w.endDate) : fmtTime(w.end, tz);
    signal2 = { code: "on_until", text: `${going ? `${going} going · ` : ""}On until ${until}` };
  } else if (saves_week >= 3) signal2 = { code: "saved_week", text: `Saved by ${saves_week} people this week` };
  else if (sold_week >= 10) signal2 = { code: "selling_fast", text: "Selling fast this week" };
  else if (going != null && going >= 1 && signal.code !== "going") signal2 = { code: "going", text: `${going} going` };
  else if (c.ticketing === "registration" && signal.code !== "free_registration")
    signal2 = { code: "free_registration", text: "Free · register to save a spot" };
  return { signal, signal2 };
}

// ---------------------------------------------------------------------------
// Services (businesses)
// ---------------------------------------------------------------------------

function serviceSignals(c: ServiceCard, now: Date): { signal: Signal; signal2: Line | null } {
  const { bookings_today, saves_week } = c.stats;
  const rated = c.rating != null && c.reviews >= 3;
  let signal: Signal;
  if (c.listed) {
    if (c.deal) signal = { kind: "hot", code: "deal", text: `${c.deal.text} with WHA` };
    else if (rated) signal = { kind: "info", code: "top_rated", text: `★ ${c.rating} from ${c.reviews} reviews` };
    else if (saves_week >= 3) signal = { kind: "info", code: "saved_week", text: `Saved by ${saves_week} people this week` };
    else signal = { kind: "info", code: "listing", text: "Listed on WHA" };
    return { signal, signal2: { code: "listed", text: "Books on their website" } };
  }
  if (c.deal) {
    const hours = (Date.parse(c.deal.ends_at) - now.getTime()) / 3_600_000;
    signal = { kind: "hot", code: "deal", text: c.deal.text + (hours > 0 && hours <= 48 ? ` · ends in ${Math.max(1, Math.round(hours))}h` : "") };
  } else if (c.paused) signal = { kind: "info", code: "paused", text: "Not taking bookings right now" };
  else if (bookings_today >= 2) signal = { kind: "info", code: "booked_today", text: `Booked ${bookings_today} times today` };
  else if (c.is_new) signal = { kind: "info", code: "new", text: "New on WHA" };
  else if (rated) signal = { kind: "info", code: "top_rated", text: `★ ${c.rating} from ${c.reviews} reviews` };
  else if (saves_week >= 3) signal = { kind: "info", code: "saved_week", text: `Saved by ${saves_week} people this week` };
  else if (c.in_app) signal = { kind: "info", code: "book_in_app", text: "Book in the app" };
  else signal = { kind: "info", code: "listing", text: "Listed on WHA" };

  let signal2: Line | null = null;
  if (c.comes_to_you) signal2 = { code: "comes_to_you", text: "Comes to you" };
  else if (c.in_app && !c.paused) signal2 = c.price_from != null ? { code: "price_from", text: c.price_from === 0 ? "Free to book" : `From ${money(c.price_from)}` } : { code: "book_in_app", text: "Book in the app" };
  return { signal, signal2 };
}

function dealText(d: any): string {
  const pct = num(d.discount_percentage);
  if (pct) return `${pct}% off`;
  return d.title;
}

// ---------------------------------------------------------------------------
// Building the pool
// ---------------------------------------------------------------------------

/**
 * Turn loaded events and businesses into cards for a viewer at `q`. Events by
 * a business that is hidden, blocked or deleted are dropped (events posted by
 * an account that is not a business, such as WHA's own, stay).
 */
export async function buildPool(eventDocs: any[], bizDocs: any[], q: FeedQuery, now: Date): Promise<Pool> {
  const today = localDate(now, q.tz);

  // Organisers of the events that are not among the nearby businesses.
  const bizById = new Map(bizDocs.map((b) => [String(b._id), b]));
  const organiserIds = [...new Set(eventDocs.map((e) => (e.user ? String(e.user) : null)).filter(Boolean) as string[])];
  const missing = organiserIds.filter((id) => !bizById.has(id));
  const organisers = new Map(bizDocs.map((b) => [String(b._id), b]));
  if (missing.length) {
    const found = await Business.find({ _id: { $in: missing } })
      .select("business_name slug status verification isblocked deletedAt")
      .lean<any[]>();
    for (const b of found) organisers.set(String(b._id), b);
  }
  const hiddenOrganiser = (b: any) => !isPubliclyVisible(b) || b.isblocked || b.deletedAt;

  type Timed = { e: any; w: NonNullable<ReturnType<typeof eventWindow>>; tz: string };
  const timed: Timed[] = [];
  for (const e of eventDocs) {
    const org = e.user ? organisers.get(String(e.user)) : null;
    if (org && hiddenOrganiser(org)) continue;
    const p = point(e);
    const area = e.city_name || e.city || null;
    const tz = auTimeZone(p?.lat, p?.lng) ?? (area && cityCoords(area) ? auTimeZone(...cityCoords(area)!) : null) ?? q.tz;
    const w = eventWindow(e, tz);
    if (!w || w.end <= now || w.start.getTime() > now.getTime() + ANY_HORIZON_DAYS * DAY_MS) continue;
    timed.push({ e, w, tz });
  }

  const eventOids = timed.map((t) => t.e._id as mongoose.Types.ObjectId);
  const bizOids = bizDocs.map((b) => b._id as mongoose.Types.ObjectId);
  const bizIds = bizDocs.map((b) => String(b._id));
  const [saves, sold, booked, rated, svcSummary, dealDocs] = await Promise.all([
    savesThisWeek([...eventOids, ...bizOids], now),
    ticketsThisWeek(eventOids, now),
    bookingsToday(bizIds, dayStart(today, q.tz)),
    ratings(bizDocs),
    servicesSummary(bizIds),
    bizOids.length
      ? Deal.find({
          user: { $in: bizOids },
          valid_till: { $gt: now },
          $expr: { $lt: [{ $ifNull: ["$current_redemptions", 0] }, "$max_redemptions"] },
        })
          .select("title slug image discount_percentage price valid_till max_redemptions current_redemptions user")
          .lean<any[]>()
      : Promise.resolve([] as any[]),
  ]);

  // ---- Events ----
  const events: PoolEvent[] = timed.map(({ e, w, tz }) => {
    const id = String(e._id);
    const p = point(e);
    const cat = eventCategory(e);
    const facts = ticketFacts(e, today);
    const org = e.user ? organisers.get(String(e.user)) : null;
    const area = e.city_name || (e.city ? titleCase(String(e.city)) : null);
    const place = e.location_tba ? null : e.venue || e.location || null;
    const card: EventCard = {
      kind: "event",
      id,
      slug: e.slug ?? null,
      title: e.title ?? "",
      image: e.image || null,
      category: cat,
      category_label: categoryLabel(cat),
      type: displayType(/^others?$/i.test(e.category ?? "") ? e.category_name : e.category, cat),
      starts_at: w.start.toISOString(),
      ends_at: w.end.toISOString(),
      timezone: tz,
      local_date: w.date,
      local_time: w.time,
      end_date: w.endDate,
      all_day: w.allDay,
      time_text: w.allDay ? (w.endDate !== w.date ? `${fmtDay(w.date)} – ${fmtDay(w.endDate)}` : "All day") : fmtTime(w.start, tz),
      place,
      area,
      location_tba: !!e.location_tba,
      lat: p?.lat ?? null,
      lng: p?.lng ?? null,
      distance_km: p ? round1(km(q.lat, q.lng, p.lat, p.lng)) : null,
      ticketing: facts.ticketing,
      price_from: facts.price,
      free: facts.price === 0,
      in_app: facts.ticketing === "paid" || facts.ticketing === "registration",
      ticket_link: facts.ticketing === "external" ? e.ticket_link || null : null,
      organiser: org ? { id: String(org._id), name: org.business_name, slug: org.slug ?? null } : null,
      sponsored: !!e.isSponsor,
      stats: { going: facts.going, tickets_left: facts.left, saves_week: saves.get(id) ?? 0, sold_week: sold.get(id) ?? 0 },
      signal: { kind: "info", code: "", text: "" },
      signal2: null,
    };
    const created = e.createdAt ? new Date(e.createdAt).getTime() : 0;
    Object.assign(card, eventSignals(card, w, created, now, q.tz));
    return {
      card,
      cats: [cat],
      start: w.start.getTime(),
      end: w.end.getTime(),
      created,
      text: searchText([card.title, card.type, card.category_label, place, area, org?.business_name]),
    };
  });

  // ---- Deals (best one per business for the service cards) ----
  const deals: DealCard[] = [];
  const bestDeal = new Map<string, any>();
  for (const d of dealDocs) {
    const b = bizById.get(String(d.user));
    if (!b) continue;
    const key = String(b._id);
    const cur = bestDeal.get(key);
    if (!cur || (d.discount_percentage || 0) > (cur.discount_percentage || 0) || ((d.discount_percentage || 0) === (cur.discount_percentage || 0) && d.valid_till < cur.valid_till)) {
      bestDeal.set(key, d);
    }
    const p = point(b);
    const remaining = Math.max(0, (d.max_redemptions || 0) - (d.current_redemptions || 0));
    const pct = num(d.discount_percentage);
    const price = num(d.price);
    deals.push({
      kind: "deal",
      id: String(d._id),
      slug: d.slug ?? null,
      title: d.title,
      image: d.image || null,
      business: { id: key, name: b.business_name, slug: b.slug ?? null, image: b.image || null },
      area: b.city_name || b.city || b.service_area?.base_city || null,
      distance_km: p ? round1(km(q.lat, q.lng, p.lat, p.lng)) : null,
      discount_percentage: pct,
      price,
      big: pct ? `${pct}%` : price ? money(price) : "Deal",
      small: pct ? "off" : price ? "only" : "",
      valid_till: new Date(d.valid_till).toISOString(),
      ends_text: remaining <= 15 ? `${remaining} left` : endsText(new Date(d.valid_till), now, q.tz),
      remaining,
    });
  }

  // ---- Services ----
  const services: PoolService[] = bizDocs.map((b) => {
    const id = String(b._id);
    const p = point(b);
    const cats = businessCategories(b);
    const rawCats: string[] = b.categories?.length ? b.categories : b.business_category ? [b.business_category] : [];
    const mode: "venue" | "mobile" = b.mode === "mobile" ? "mobile" : "venue";
    const area = b.city_name || (b.city ? titleCase(String(b.city)) : null) || b.service_area?.base_city || null;
    const distance = p ? round1(km(q.lat, q.lng, p.lat, p.lng)) : null;
    const radius = num(b.service_area?.travel_radius_km);
    const sameCity = !!q.city && !!area && area.trim().toLowerCase() === q.city;
    const comesToYou = mode === "mobile" && (radius == null ? sameCity || (distance != null && distance <= 40) : distance != null && distance <= radius);
    const svc = svcSummary.get(id);
    const listed = b.booking_model === "listed";
    const r = rated.get(id);
    const live = b.went_live_at ? new Date(b.went_live_at) : null;
    const d = bestDeal.get(id);
    const type = displayType(rawCats.find((c) => businessCategories({ categories: [c] })[0] === cats[0]) ?? rawCats[0], cats[0]);
    const card: ServiceCard = {
      kind: "service",
      id,
      slug: b.slug ?? null,
      title: b.business_name,
      image: b.image || b.venue_images?.[0] || null,
      category: cats[0],
      category_label: categoryLabel(cats[0]),
      categories: cats,
      type,
      meta: [type, comesToYou ? "Comes to you" : area].filter(Boolean).join(" · "),
      area,
      mode,
      comes_to_you: comesToYou,
      lat: p?.lat ?? null,
      lng: p?.lng ?? null,
      distance_km: distance,
      rating: r?.avg ?? null,
      reviews: r?.n ?? 0,
      price_from: svc?.from ?? null,
      listed,
      booking_link: listed ? b.booking_link || null : null,
      in_app: !listed && !!svc?.count,
      paused: isPaused(b.pause, now),
      is_new: !!live && now.getTime() - live.getTime() < NEW_DAYS * DAY_MS,
      went_live_at: live ? live.toISOString() : null,
      sponsored: !!b.isSponsor,
      deal: d
        ? { id: String(d._id), title: d.title, text: dealText(d), discount_percentage: num(d.discount_percentage), ends_at: new Date(d.valid_till).toISOString() }
        : null,
      stats: { bookings_today: booked.get(id) ?? 0, saves_week: saves.get(id) ?? 0 },
      signal: { kind: "info", code: "", text: "" },
      signal2: null,
    };
    Object.assign(card, serviceSignals(card, now));
    return {
      card,
      cats,
      pause: b.pause,
      text: searchText([card.title, ...rawCats, ...cats.map(categoryLabel), area, b.location]),
    };
  });

  // Mobile businesses without coordinates were matched by city; others must be in range.
  const inRange = (s: PoolService) => s.card.distance_km == null || s.card.distance_km <= q.radius_km || s.card.comes_to_you;
  const kept = services.filter(inRange);
  const keptIds = new Set(kept.map((s) => s.card.id));
  return {
    events: events.filter((e) => e.card.distance_km == null || e.card.distance_km <= q.radius_km),
    services: kept,
    deals: deals.filter((d) => keptIds.has(d.business.id)),
  };
}

/** Same pool for a list of ids, wherever they are (hand-picked placements). */
export async function buildPoolForIds(eventIds: string[], serviceIds: string[], q: FeedQuery, now: Date): Promise<Pool> {
  const [events, biz] = await Promise.all([loadEventDocs({ ids: eventIds }, now, q.tz), loadBusinessDocs({ ids: serviceIds })]);
  const pool = await buildPool(events, biz, { ...q, radius_km: Number.MAX_SAFE_INTEGER }, now);
  return pool;
}

export function isPausedAt(s: PoolService, at: Date): boolean {
  return isPaused(s.pause, at);
}
