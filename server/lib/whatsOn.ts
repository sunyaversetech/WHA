import { connectToDb } from "@/lib/db";
import FeedCollection from "@/server/models/FeedCollection.model";
import FeedPlacement, { type PlacementTag } from "@/server/models/FeedPlacement.model";
import { addDays, dayStart, dayTitle, fmtDay, lensWindow, localDate, type Lens } from "./feedTime";
import {
  buildPool,
  buildPoolForIds,
  isPausedAt,
  loadBusinessDocs,
  loadEventDocs,
  type DealCard,
  type EventCard,
  type Pool,
  type PoolEvent,
  type PoolService,
  type ServiceCard,
} from "./whatsOnPool";
import { isCurated, type FeedQuery } from "./whatsOnQuery";

// GET /api/mobile/v1/whats-on: the app's Explore feed, in the block shapes its
// screen already draws (featured, collections, rail, top, deals, day).
//
// With no filters it is the curated What's On page. With a tab, lens, sort,
// category, search or switch set, results are grouped by day (or listed in
// the chosen order), with a row of services and deals near the viewer, and a
// "Popular near you" fallback when nothing matches.

type Card = EventCard | ServiceCard;
export type FeaturedCard = Card & { tag: string; tag_code: PlacementTag; pitch: string };
export type RankedCard = Card & { rank: number };

export type CollectionTile = {
  key: string;
  title: string;
  subtitle: string;
  image: string | null;
  icon: string | null;
  color: string | null;
  ranked: boolean;
  count: number;
};

export type FeedBlock =
  | { type: "featured"; key: string; title: string; items: FeaturedCard[] }
  | { type: "collections"; key: string; title: string; sub: string; items: CollectionTile[] }
  | { type: "rail"; key: string; title: string; sub: string; items: Card[]; ranked?: boolean }
  | { type: "day"; key: string; title: string; sub: string; items: Card[] }
  | { type: "deals"; key: string; title: string; items: DealCard[] }
  | { type: "top"; key: string; collection: string; eyebrow: string; title: string; count: number; items: RankedCard[] };

export type WhatsOn = {
  blocks: FeedBlock[];
  /** Events and services matching (curated: everything near the viewer). */
  total: number;
  /** Matching events and services included in the blocks (lists are capped). */
  shown: number;
  curated: boolean;
  /** Nothing matched, so the blocks hold popular picks near the viewer instead. */
  fallback: boolean;
};

const FEATURED_MAX = 5;
const WEEKEND_MAX = 20;
const TOP_PREVIEW = 5;
const DEALS_MAX = 10;
const TRENDING_MAX = 5;
const NEW_RAIL_DAYS = 60;
const NEW_RAIL_MAX = 10;
const DAY_EVENTS_MAX = 60;
const SERVICES_MAX = 40;
const RAIL_SERVICES = 8;
const FLAT_MAX = 60;
const FALLBACK_KM = 25;
const DAY_MS = 86_400_000;

const TAG_LABEL: Record<PlacementTag, string> = {
  featured: "Featured",
  new: "New on WHA",
  sponsored: "Sponsored",
  app_deal: "App deal",
};

const plural = (n: number, one: string, many = one + "s") => `${n} ${n === 1 ? one : many}`;
const dist = (c: Card) => c.distance_km ?? Number.MAX_VALUE;

// ---------------------------------------------------------------------------
// Matching and ordering
// ---------------------------------------------------------------------------

function searchWords(q: string): string[] {
  return q
    .toLowerCase()
    .split(" ")
    .filter(Boolean)
    .map((w) => (w.length > 3 ? w.replace(/s$/, "") : w));
}

const textMatch = (text: string, words: string[]) => words.every((w) => text.includes(w));

/** Word-search matches by id, with their place in the results (0 is best). */
type Hits = { events: Map<string, number>; services: Map<string, number> } | null;
const hitsOf = (q: FeedQuery): Hits =>
  q.hits ? { events: new Map(q.hits.events.map((id, i) => [id, i])), services: new Map(q.hits.services.map((id, i) => [id, i])) } : null;
/** Word-search matches first, in their order; the rest keep the order they had. */
const hitsFirst = <T extends { card: { id: string } }>(list: T[], rank: Map<string, number> | undefined): T[] =>
  rank ? [...list].sort((a, b) => (rank.get(a.card.id) ?? 1e9) - (rank.get(b.card.id) ?? 1e9)) : list;

function eventMatches(e: PoolEvent, q: FeedQuery, words: string[], hits: Hits): boolean {
  if (q.free && !e.card.free) return false;
  if (q.in_app && !e.card.in_app) return false;
  const inCats = q.cats.includes(e.cats[0]);
  if (hits) return hits.events.has(e.card.id) || inCats;
  if (q.cats.length && !inCats) return false;
  return textMatch(e.text, words);
}

function serviceMatches(s: PoolService, q: FeedQuery, words: string[], hits: Hits): boolean {
  if (q.free) return false; // "Free events only"
  if (q.in_app && !s.card.in_app) return false;
  const inCats = s.cats.some((c) => q.cats.includes(c));
  if (hits) return hits.services.has(s.card.id) || inCats;
  if (q.cats.length && !inCats) return false;
  return textMatch(s.text, words);
}

function eventInLens(e: PoolEvent, win: { from: Date; to: Date }, now: Date): boolean {
  return e.end > now.getTime() && e.end > win.from.getTime() && e.start < win.to.getTime();
}

/** Today: bookable in the app and not paused. This weekend: not paused. */
function serviceInLens(s: PoolService, lens: Lens, win: { from: Date; to: Date }, now: Date): boolean {
  if (lens === "any") return true;
  const at = new Date(Math.max(now.getTime(), win.from.getTime()));
  if (lens === "today") return s.card.in_app && !isPausedAt(s, at);
  return !isPausedAt(s, at);
}

const bySoonest = (a: PoolEvent, b: PoolEvent) => a.start - b.start || a.card.title.localeCompare(b.card.title);

/** Recommended order for services: open first, then deals, bookable in the app, rating, distance. */
function serviceRec(a: PoolService, b: PoolService): number {
  return (
    Number(a.card.paused) - Number(b.card.paused) ||
    Number(!!b.card.deal) - Number(!!a.card.deal) ||
    Number(b.card.in_app) - Number(a.card.in_app) ||
    (b.card.rating ?? 0) - (a.card.rating ?? 0) ||
    b.card.reviews - a.card.reviews ||
    dist(a.card) - dist(b.card)
  );
}

const byRating = (a: PoolService, b: PoolService) =>
  (b.card.rating ?? -1) - (a.card.rating ?? -1) || b.card.reviews - a.card.reviews || dist(a.card) - dist(b.card);

function topDeals(deals: DealCard[]): DealCard[] {
  return [...deals]
    .sort((a, b) => (b.discount_percentage ?? 0) - (a.discount_percentage ?? 0) || a.valid_till.localeCompare(b.valid_till))
    .slice(0, DEALS_MAX);
}

// ---------------------------------------------------------------------------
// Collections
// ---------------------------------------------------------------------------

type CollectionDoc = {
  key: string;
  title: string;
  subtitle?: string;
  image?: string | null;
  icon?: string | null;
  color?: string | null;
  kind: "rule" | "manual";
  rule?: { kinds?: string[]; categories?: string[]; free_only?: boolean; in_app_only?: boolean; sort?: string };
  items?: { kind: "event" | "service"; id: unknown }[];
  limit?: number;
  ranked?: boolean;
  cities?: string[];
};

async function collectionsFor(q: FeedQuery): Promise<CollectionDoc[]> {
  const all = await FeedCollection.find({ active: true }).sort({ position: 1, createdAt: 1 }).lean<CollectionDoc[]>();
  return all.filter((c) => !c.cities?.length || (q.city != null && c.cities.includes(q.city)));
}

function popularity(c: Card): number {
  return c.kind === "event"
    ? c.stats.saves_week * 3 + c.stats.sold_week
    : c.stats.saves_week * 3 + c.stats.bookings_today * 2;
}

function collectionCards(c: CollectionDoc, pool: Pool): Card[] {
  const limit = c.limit ?? 20;
  if (c.kind === "manual") {
    const ev = new Map(pool.events.map((e) => [e.card.id, e.card]));
    const sv = new Map(pool.services.map((s) => [s.card.id, s.card]));
    return (c.items ?? [])
      .map((i) => (i.kind === "event" ? ev.get(String(i.id)) : sv.get(String(i.id))))
      .filter((x): x is Card => !!x)
      .slice(0, limit);
  }
  const r = c.rule ?? {};
  const kinds = r.kinds?.length ? r.kinds : ["event", "service"];
  const cats = r.categories ?? [];
  const events = kinds.includes("event")
    ? pool.events.filter(
        (e) => (!cats.length || cats.includes(e.cats[0])) && (!r.free_only || e.card.free) && (!r.in_app_only || e.card.in_app),
      )
    : [];
  const services =
    kinds.includes("service") && !r.free_only
      ? pool.services.filter((s) => (!cats.length || s.cats.some((k) => cats.includes(k))) && (!r.in_app_only || s.card.in_app))
      : [];
  let cards: Card[];
  switch (r.sort) {
    case "rating":
      cards = [...[...services].sort(byRating).map((s) => s.card), ...[...events].sort(bySoonest).map((e) => e.card)];
      break;
    case "near":
      cards = [...events.map((e) => e.card), ...services.map((s) => s.card)].sort((a, b) => dist(a) - dist(b));
      break;
    case "new": {
      const when = (x: { card: Card; created?: number }) =>
        x.card.kind === "service" ? (x.card.went_live_at ? Date.parse(x.card.went_live_at) : 0) : x.created ?? 0;
      cards = [...events, ...services].sort((a, b) => when(b) - when(a)).map((x) => x.card);
      break;
    }
    case "popular":
      cards = [...events.map((e) => e.card), ...services.map((s) => s.card)].sort(
        (a, b) => popularity(b) - popularity(a) || dist(a) - dist(b),
      );
      break;
    default:
      cards = [...[...events].sort(bySoonest).map((e) => e.card), ...[...services].sort(serviceRec).map((s) => s.card)];
  }
  return cards.slice(0, limit);
}

function tile(c: CollectionDoc, count: number): CollectionTile {
  return {
    key: c.key,
    title: c.title,
    subtitle: c.subtitle ?? "",
    image: c.image ?? null,
    icon: c.icon ?? null,
    color: c.color ?? null,
    ranked: !!c.ranked,
    count,
  };
}

// ---------------------------------------------------------------------------
// Featured
// ---------------------------------------------------------------------------

function autoPitch(c: Card): string {
  if (c.kind === "event") {
    if (c.stats.sold_week >= 10) return "Tickets selling fast";
    const price = c.free ? "Free" : c.price_from != null ? `From A$${c.price_from}` : null;
    return [fmtDay(c.local_date), c.all_day ? null : c.time_text, price].filter(Boolean).join(" · ");
  }
  if (c.deal) return c.deal.title;
  if (c.is_new) return "Just joined WHA";
  if (c.rating != null && c.reviews >= 3) return `★ ${c.rating} from ${c.reviews} reviews`;
  return c.type;
}

async function featured(q: FeedQuery, pool: Pool, now: Date): Promise<FeaturedCard[]> {
  const placements = await FeedPlacement.find({
    active: true,
    $and: [
      { $or: [{ starts_at: null }, { starts_at: { $lte: now } }] },
      { $or: [{ ends_at: null }, { ends_at: { $gt: now } }] },
    ],
  })
    .sort({ position: 1, createdAt: -1 })
    .limit(30)
    .lean<any[]>();
  const here = placements.filter((p) => !p.cities?.length || (q.city != null && p.cities.includes(q.city)));

  const ev = new Map<string, Card>(pool.events.map((e) => [e.card.id, e.card]));
  const sv = new Map<string, Card>(pool.services.map((s) => [s.card.id, s.card]));
  // A placement aimed at this city is shown even when its item is further away.
  const far = (kind: string, map: Map<string, Card>) =>
    here.filter((p) => p.kind === kind && p.cities?.length && !map.has(String(p.item_id))).map((p) => String(p.item_id));
  const farEvents = far("event", ev);
  const farServices = far("service", sv);
  if (farEvents.length || farServices.length) {
    const extra = await buildPoolForIds(farEvents, farServices, q, now);
    for (const e of extra.events) ev.set(e.card.id, e.card);
    for (const s of extra.services) sv.set(s.card.id, s.card);
  }

  const out: FeaturedCard[] = [];
  const seen = new Set<string>();
  const add = (card: Card | undefined, tag: PlacementTag, pitch?: string) => {
    if (!card || out.length >= FEATURED_MAX || seen.has(card.kind + card.id)) return;
    seen.add(card.kind + card.id);
    out.push({ ...card, tag: TAG_LABEL[tag], tag_code: tag, pitch: pitch || autoPitch(card) });
  };
  for (const p of here) add((p.kind === "event" ? ev : sv).get(String(p.item_id)), p.tag, p.pitch);

  // Fill the rest from real signals: paid sponsorships, new businesses, live deals.
  for (const e of [...pool.events].sort(bySoonest)) if (e.card.sponsored) add(e.card, "sponsored");
  for (const s of [...pool.services].sort(serviceRec)) if (s.card.sponsored) add(s.card, "sponsored");
  for (const s of [...pool.services].filter((s) => s.card.is_new).sort((a, b) => (b.card.went_live_at ?? "").localeCompare(a.card.went_live_at ?? "")))
    add(s.card, "new");
  for (const s of [...pool.services].filter((s) => s.card.deal).sort(serviceRec)) add(s.card, "app_deal");
  return out;
}

// ---------------------------------------------------------------------------
// The two kinds of page
// ---------------------------------------------------------------------------

async function nearPool(q: FeedQuery, now: Date): Promise<Pool> {
  const [events, businesses] = await Promise.all([loadEventDocs({ near: q }, now, q.tz), loadBusinessDocs({ near: q })]);
  return buildPool(events, businesses, q, now);
}

async function curatedPage(q: FeedQuery, pool: Pool, now: Date): Promise<WhatsOn> {
  const blocks: FeedBlock[] = [];
  const [feat, collections] = await Promise.all([featured(q, pool, now), collectionsFor(q)]);
  if (feat.length) blocks.push({ type: "featured", key: "featured", title: "Featured", items: feat });

  const withCards = collections.map((c) => ({ c, cards: collectionCards(c, pool) })).filter((x) => x.cards.length);
  if (withCards.length) {
    blocks.push({
      type: "collections",
      key: "collections",
      title: "Collections",
      sub: "Hand-picked by WHA",
      items: withCards.map(({ c, cards }) => tile(c, cards.length)),
    });
  }

  const weekendWin = lensWindow("weekend", now, q.tz);
  const weekend = pool.events.filter((e) => eventInLens(e, weekendWin, now)).sort(bySoonest);
  if (weekend.length) {
    blocks.push({
      type: "rail",
      key: "weekend",
      title: "This weekend",
      sub: plural(weekend.length, "event"),
      items: weekend.slice(0, WEEKEND_MAX).map((e) => e.card),
    });
  }

  for (const { c, cards } of withCards.filter((x) => x.c.ranked)) {
    blocks.push({
      type: "top",
      key: `top:${c.key}`,
      collection: c.key,
      eyebrow: "WHA list",
      title: c.title,
      count: cards.length,
      items: cards.slice(0, TOP_PREVIEW).map((card, i) => ({ ...card, rank: i + 1 })),
    });
  }

  const deals = topDeals(pool.deals);
  if (deals.length) blocks.push({ type: "deals", key: "deals", title: "Top deals", items: deals });

  const trending = pool.events
    .filter((e) => popularity(e.card) > 0)
    .sort((a, b) => popularity(b.card) - popularity(a.card) || bySoonest(a, b))
    .slice(0, TRENDING_MAX);
  if (trending.length) {
    blocks.push({
      type: "rail",
      key: "trending",
      title: "Trending now",
      sub: "Most saved and booked this week",
      ranked: true,
      items: trending.map((e, i) => ({ ...e.card, rank: i + 1 })),
    });
  }

  const fresh = pool.services
    .filter((s) => s.card.went_live_at && now.getTime() - Date.parse(s.card.went_live_at) < NEW_RAIL_DAYS * DAY_MS)
    .sort((a, b) => b.card.went_live_at!.localeCompare(a.card.went_live_at!))
    .slice(0, NEW_RAIL_MAX);
  if (fresh.length) blocks.push({ type: "rail", key: "new", title: "New on WHA", sub: "Just joined", items: fresh.map((s) => s.card) });

  const total = pool.events.length + pool.services.length;
  return { blocks, total, shown: total, curated: true, fallback: false };
}

function filteredPage(q: FeedQuery, pool: Pool, now: Date): WhatsOn {
  // Named dates (Ask WHA) take the lens's place; services are then judged as for a weekend: open on the first day.
  const win = q.dates ? { from: dayStart(q.dates.from, q.tz), to: dayStart(addDays(q.dates.to, 1), q.tz) } : lensWindow(q.lens, now, q.tz);
  const lens: Lens = q.dates ? "weekend" : q.lens;
  const words = searchWords(q.q);
  const hits = hitsOf(q);
  const evPool = q.tab === "services" ? [] : pool.events.filter((e) => eventMatches(e, q, words, hits));
  const svPool = q.tab === "events" ? [] : pool.services.filter((s) => serviceMatches(s, q, words, hits));
  // With word-search matches, the best of them must survive the cut-offs below.
  const evIn = hitsFirst(evPool.filter((e) => eventInLens(e, win, now)).sort(bySoonest), hits?.events);
  const svIn = hitsFirst(svPool.filter((s) => serviceInLens(s, lens, win, now)).sort(serviceRec), hits?.services);
  const total = evIn.length + svIn.length;
  const blocks: FeedBlock[] = [];
  let shown = 0;

  if (q.sort !== "rec") {
    const title = { soon: "Soonest", near: "Nearest", rate: "Highest rated" }[q.sort];
    let flat: Card[];
    if (q.sort === "soon") flat = [...evIn.map((e) => e.card), ...svIn.map((s) => s.card)];
    else if (q.sort === "near") flat = [...evIn.map((e) => e.card), ...svIn.map((s) => s.card)].sort((a, b) => dist(a) - dist(b));
    else flat = [...[...svIn].sort(byRating).map((s) => s.card), ...evIn.map((e) => e.card)];
    flat = flat.slice(0, FLAT_MAX);
    shown = flat.length;
    if (flat.length) blocks.push({ type: "day", key: `sort:${q.sort}`, title, sub: plural(total, "pick"), items: flat });
  } else {
    const evShown = evIn.slice(0, DAY_EVENTS_MAX);
    const byDay = new Map<string, PoolEvent[]>();
    for (const e of evShown) {
      const date = localDate(new Date(Math.max(e.start, now.getTime())), q.tz);
      byDay.set(date, [...(byDay.get(date) ?? []), e]);
    }
    for (const [date, list] of byDay) {
      blocks.push({
        type: "day",
        key: `day:${date}`,
        title: dayTitle(date, now, q.tz),
        sub: `${fmtDay(date)} · ${plural(list.length, "event")}`,
        items: list.map((e) => e.card),
      });
    }
    shown = evShown.length;
    if (svIn.length) {
      const title = q.lens === "today" ? "Book for today" : q.lens === "weekend" ? "Book for this weekend" : "Book a local pro";
      const sub = plural(svIn.length, "service");
      if (q.tab === "services" || !evIn.length) {
        const items = svIn.slice(0, SERVICES_MAX).map((s) => s.card);
        blocks.push({ type: "day", key: "services", title, sub, items });
        shown += items.length;
      } else {
        const items = svIn.slice(0, RAIL_SERVICES).map((s) => s.card);
        blocks.splice(Math.min(1, blocks.length), 0, { type: "rail", key: "services", title, sub, items });
        shown += items.length;
      }
    }
    if (q.tab !== "events" && blocks.length) {
      const ids = new Set(svPool.map((s) => s.card.id));
      const deals = topDeals(pool.deals.filter((d) => ids.has(d.business.id)));
      if (deals.length) blocks.splice(Math.min(2, blocks.length), 0, { type: "deals", key: "deals", title: "Deals near you", items: deals });
    }
  }

  let fallback = false;
  if (!total) {
    const near = [
      ...(q.tab === "services" ? [] : pool.events.map((e) => e.card as Card)),
      ...(q.tab === "events" ? [] : pool.services.map((s) => s.card as Card)),
    ]
      .filter((c) => c.distance_km != null && (c.distance_km <= FALLBACK_KM || (c.kind === "service" && c.comes_to_you && c.distance_km <= 40)))
      .sort((a, b) => dist(a) - dist(b))
      .slice(0, 8);
    if (near.length) {
      blocks.push({ type: "day", key: "popular-near", title: "Popular near you", sub: plural(near.length, "pick"), items: near });
      fallback = true;
    }
  }
  return { blocks, total, shown, curated: false, fallback };
}

export async function buildWhatsOn(q: FeedQuery, now = new Date()): Promise<WhatsOn> {
  await connectToDb();
  const pool = await nearPool(q, now);
  return isCurated(q) ? curatedPage(q, pool, now) : filteredPage(q, pool, now);
}

/** One collection near the viewer, every item (up to its limit). Null when there is no such active collection here. */
export async function buildCollection(
  key: string,
  q: FeedQuery,
  now = new Date(),
): Promise<{ collection: CollectionTile; items: (Card | RankedCard)[] } | null> {
  await connectToDb();
  const c = (await collectionsFor(q)).find((x) => x.key === key);
  if (!c) return null;
  const pool = await nearPool(q, now);
  const cards = collectionCards(c, pool);
  return {
    collection: tile(c, cards.length),
    items: c.ranked ? cards.map((card, i) => ({ ...card, rank: i + 1 })) : cards,
  };
}

export type FeedListName = "events" | "services" | "sorted";

/**
 * Everything a filtered page lists, in the same order, for paging past its
 * caps: `events` (day lists, soonest first), `services` (the services list or
 * rail), or `sorted` (the single list when sort isn't rec).
 */
export async function buildFeedList(q: FeedQuery, list: FeedListName, offset: number, limit: number, now = new Date()) {
  await connectToDb();
  const pool = await nearPool(q, now);
  const win = lensWindow(q.lens, now, q.tz);
  const words = searchWords(q.q);
  const evIn = (q.tab === "services" ? [] : pool.events.filter((e) => eventMatches(e, q, words, null)))
    .filter((e) => eventInLens(e, win, now))
    .sort(bySoonest);
  const svIn = (q.tab === "events" ? [] : pool.services.filter((s) => serviceMatches(s, q, words, null)))
    .filter((s) => serviceInLens(s, q.lens, win, now))
    .sort(serviceRec);
  let all: Card[];
  if (list === "events") all = evIn.map((e) => e.card);
  else if (list === "services") all = svIn.map((s) => s.card);
  else if (q.sort === "near") all = [...evIn.map((e) => e.card), ...svIn.map((s) => s.card)].sort((a, b) => dist(a) - dist(b));
  else if (q.sort === "rate") all = [...[...svIn].sort(byRating).map((s) => s.card), ...evIn.map((e) => e.card)];
  else all = [...evIn.map((e) => e.card), ...svIn.map((s) => s.card)];
  const items = all.slice(offset, offset + limit);
  return { items, total: all.length, next_offset: offset + items.length < all.length ? offset + items.length : null };
}
