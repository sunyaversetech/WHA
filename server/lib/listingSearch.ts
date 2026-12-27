import Event from "@/server/models/Event.model";
import Business from "@/server/models/Business.model";
import { Service } from "@/server/models/Service.model";
import { withPublicVisibility } from "./businessSetup";
import { addDays, localDate } from "./feedTime";
import logger from "@/lib/logger";

// Word search over listings with MongoDB Atlas Search ($search): typos, word
// endings ("classes" finds "class"), synonyms ("kids" finds "children") and
// relevance. Three indexes, one a collection (the free tier allows three):
//   events_search      events      title, description, category, venue, …
//   businesses_search  businesses  name, categories, about, city
//   services_search    services    name, description, category
// scripts/setup-atlas-search.mjs creates them and the synonym list; their
// definitions are in ATLAS_SEARCH_INDEX.json. Where the indexes don't exist
// (a local MongoDB, or before setup) searches find nothing or fail, and callers
// fall back to plain word matching.

export const SEARCH_INDEX = { events: "events_search", businesses: "businesses_search", services: "services_search" } as const;
export const SYNONYMS = "wha_synonyms";
const MAX_HITS = 60;
const SUGGESTIONS = 6;

type Scored = { _id: unknown; score: number; business_id?: string };

/** One collection's matches for the words, best first. Synonyms can't be mixed with typo tolerance, so each gets its own clause. */
function wordSearch(index: string, query: string, strong: string[], rest: string[], extra: Record<string, unknown>[] = []) {
  return [
    {
      $search: {
        index,
        compound: {
          should: [
            { text: { query, path: strong, synonyms: SYNONYMS, score: { boost: { value: 3 } } } },
            { text: { query, path: rest, synonyms: SYNONYMS } },
            { text: { query, path: [...strong, ...rest], fuzzy: { maxEdits: 1, prefixLength: 2 } } },
          ],
          minimumShouldMatch: 1,
          ...(extra.length ? { mustNot: extra } : {}),
        },
      },
    },
    { $limit: MAX_HITS },
  ];
}

export type ListingHits = { events: string[]; services: string[] };

/**
 * Listings matching the words: event ids and business ids (a business matches
 * through its own page or any of its services), each best first. Null when
 * Atlas Search can't be used here.
 */
export async function searchListings(keywords: string[]): Promise<ListingHits | null> {
  const query = keywords.join(" ").trim();
  if (!query) return { events: [], services: [] };
  const score = { $meta: "searchScore" };
  // Each collection by itself: one missing index must not take the others' matches with it.
  let failed = 0;
  const run = (search: Promise<Scored[]>) =>
    search.catch((err) => {
      failed += 1;
      logger.warn({ err: String(err) }, "Atlas Search failed for a collection");
      return [] as Scored[];
    });
  const [events, businesses, services] = await Promise.all([
    run(
      Event.aggregate<Scored>([
        ...wordSearch(SEARCH_INDEX.events, query, ["title", "category", "category_name"], ["description", "venue", "location", "host_name", "community_name"], [
          { equals: { path: "archived", value: true } },
        ]),
        { $project: { score } },
      ]).exec(),
    ),
    run(
      Business.aggregate<Scored>([
        ...wordSearch(SEARCH_INDEX.businesses, query, ["business_name", "categories", "business_category"], ["about", "city", "city_name", "location"]),
        { $project: { score } },
      ]).exec(),
    ),
    run(
      Service.aggregate<Scored>([
        ...wordSearch(SEARCH_INDEX.services, query, ["name", "category"], ["description"]),
        { $match: { is_active: { $ne: false } } },
        { $project: { score, business_id: 1 } },
      ]).exec(),
    ),
  ]);
  if (failed === 3) return null;
  // A business scores by its best match: its page or one of its services.
  const best = new Map<string, number>();
  for (const b of businesses) best.set(String(b._id), b.score);
  for (const s of services) if (s.business_id) best.set(s.business_id, Math.max(best.get(s.business_id) ?? 0, s.score));
  return {
    events: events.map((e: Scored) => String(e._id)),
    services: [...best].sort((a, b) => b[1] - a[1]).slice(0, MAX_HITS).map(([id]) => id),
  };
}

export type Suggestion = { text: string; kind: "event" | "service" };

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Names that start like what's being typed: upcoming events and live businesses, six at most. */
export async function suggestListings(typed: string, now = new Date(), tz = "Australia/Sydney"): Promise<Suggestion[]> {
  const query = typed.trim();
  if (query.length < 2) return [];
  const upcoming = { archived: { $ne: true }, cancelled_at: null, $or: [{ "dateRange.to": { $gte: addDays(localDate(now, tz), -1) } }, { "dateRange.from": { $gte: addDays(localDate(now, tz), -1) } }] };
  const visible = withPublicVisibility({ isblocked: { $ne: true }, deletedAt: null });
  const complete = (index: string, path: string) => ({ $search: { index, autocomplete: { query, path, fuzzy: { maxEdits: 1, prefixLength: 1 } } } });

  let events: { title?: string }[] = [];
  let businesses: { business_name?: string }[] = [];
  try {
    [events, businesses] = await Promise.all([
      Event.aggregate([complete(SEARCH_INDEX.events, "title"), { $limit: 30 }, { $match: upcoming }, { $limit: SUGGESTIONS }, { $project: { title: 1 } }]),
      Business.aggregate([complete(SEARCH_INDEX.businesses, "business_name"), { $limit: 30 }, { $match: visible }, { $limit: SUGGESTIONS }, { $project: { business_name: 1 } }]),
    ]);
  } catch {
    // No Atlas Search here: the plain lookup below answers.
  }
  if (!events.length && !businesses.length) {
    const starts = { $regex: `(^|\\s)${escapeRegex(query)}`, $options: "i" };
    [events, businesses] = await Promise.all([
      Event.find({ ...upcoming, title: starts }).select("title").limit(SUGGESTIONS).lean<{ title?: string }[]>(),
      Business.find({ ...visible, business_name: starts }).select("business_name").limit(SUGGESTIONS).lean<{ business_name?: string }[]>(),
    ]);
  }
  // Events and businesses in turn, without repeats.
  const out: Suggestion[] = [];
  const seen = new Set<string>();
  const add = (text: string | undefined, kind: Suggestion["kind"]) => {
    const t = (text ?? "").trim();
    if (!t || seen.has(t.toLowerCase()) || out.length >= SUGGESTIONS) return;
    seen.add(t.toLowerCase());
    out.push({ text: t, kind });
  };
  for (let i = 0; i < SUGGESTIONS; i++) {
    add(events[i]?.title, "event");
    add(businesses[i]?.business_name, "service");
  }
  return out;
}
