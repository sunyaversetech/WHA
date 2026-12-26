import { buildWhatsOn } from "./whatsOn";
import { cachedFeed, feedCacheKey } from "./feedCache";
import { searchListings, type ListingHits } from "./listingSearch";
import { parseAsk, plainWords, redescribe, tidyFilters, type AskFilters } from "./askParse";
import type { FeedQuery } from "./whatsOnQuery";

// Ask WHA: a person types what they're after ("something fun for kids this
// weekend") and gets picks from real listings near them. No language model:
//
//   1. Rules read the question into What's On filters (askParse.ts): the day,
//      free, deals, a top price, a sort, categories and the search words.
//   2. The search words go to MongoDB Atlas Search (listingSearch.ts), which
//      finds the listings that match them, allowing for typos and synonyms.
//   3. The What's On feed is searched with the filters and those matches near
//      the person (loosened when nothing matches), best matches first.

export { AskFiltersSchema, type AskFilters } from "./askParse";

const MAX_PICKS = 5;
const CANDIDATES = 12;

type AnyCard = { kind: string; id: string; [k: string]: any };

function cardsOf(feed: Awaited<ReturnType<typeof buildWhatsOn>>): AnyCard[] {
  const seen = new Set<string>();
  const out: AnyCard[] = [];
  for (const b of feed.blocks) {
    if (b.type === "collections") continue;
    for (const c of b.items as AnyCard[]) {
      if (!c?.id || seen.has(`${c.kind}:${c.id}`)) continue;
      seen.add(`${c.kind}:${c.id}`);
      out.push(c);
    }
  }
  return out;
}

const priceOf = (c: AnyCard) => (c.free ? 0 : typeof c.price_from === "number" ? c.price_from : typeof c.price === "number" ? c.price : null);

/**
 * Search the feed. `relax` 0: as asked; 1: without the search words; 2: on
 * any day as well.
 */
async function search(base: FeedQuery, f: AskFilters, hits: ListingHits | null, relax: 0 | 1 | 2) {
  const matched = relax === 0 && !!hits && (hits.events.length > 0 || hits.services.length > 0);
  // Without word-search matches, plain matching: words that name a category are covered by it; the others must be in the listing.
  const words = relax >= 1 || matched ? "" : plainWords(f).join(" ");
  const q: FeedQuery = {
    ...base,
    tab: f.deals_only ? "all" : f.tab,
    lens: relax >= 2 ? "any" : f.lens,
    sort: f.sort === "cheap" ? "rec" : f.sort,
    cats: f.categories,
    free: f.free_only,
    in_app: f.in_app_only,
    q: words,
    ...(f.dates && relax < 2 ? { dates: { from: f.dates.from, to: f.dates.to } } : {}),
    ...(matched ? { hits: hits! } : {}),
  };
  const { value } = await cachedFeed(feedCacheKey("ask", q), () => buildWhatsOn(q));
  // When nothing matches, the feed shows popular picks instead: not matches.
  if (value.fallback) return { cards: [] as AnyCard[], popular: cardsOf(value).filter((c) => c.kind !== "deal") };
  let cards = cardsOf(value).filter((c) => (f.deals_only ? c.kind === "deal" || !!c.deal : c.kind !== "deal"));
  if (f.max_price != null) cards = cards.filter((c) => {
    const p = priceOf(c);
    return p == null || p <= f.max_price!;
  });
  if (f.sort === "cheap") cards.sort((a, b) => (priceOf(a) ?? 1e9) - (priceOf(b) ?? 1e9));
  else if (matched && f.sort === "rec") {
    // Best word matches first, events and services in turn; the category's other listings after.
    const rank = (c: AnyCard) => (c.kind === "event" ? hits!.events.indexOf(c.id) : c.kind === "service" ? hits!.services.indexOf(c.id) : -1);
    const at = (c: AnyCard) => (rank(c) < 0 ? 1e9 : rank(c));
    cards = cards.map((c, i) => ({ c, i })).sort((a, b) => at(a.c) - at(b.c) || a.i - b.i).map((x) => x.c);
  }
  return { cards, popular: [] as AnyCard[] };
}

/** Why a listing was picked, from its own facts. */
function whyOf(c: AnyCard): string {
  const parts: (string | null)[] =
    c.kind === "event"
      ? [c.time_text, c.place ?? c.area ?? null]
      : c.kind === "deal"
        ? [c.business?.name ?? null, c.ends_text ?? null]
        : [c.rating ? `Rated ${c.rating} from ${c.reviews} review${c.reviews === 1 ? "" : "s"}` : (c.type ?? c.category_label ?? null), c.comes_to_you ? "Comes to you" : (c.area ?? null)];
  const p = priceOf(c);
  if (c.kind !== "deal") parts.push(c.free ? "Free" : p != null ? `From A$${p}` : null);
  if (typeof c.distance_km === "number" && c.distance_km >= 1) parts.push(`${Math.round(c.distance_km)} km away`);
  if (c.deal?.text) parts.push(c.deal.text);
  return parts.filter(Boolean).join(" · ");
}

/** Short follow-ups that narrow this search (each only changes a filter). */
function followUps(f: AskFilters): string[] {
  const out: string[] = [];
  if (!f.free_only) out.push("Free ones");
  if (f.lens === "any" && !f.dates) out.push("This weekend");
  else if (f.lens !== "today") out.push("Today");
  if (f.sort !== "near") out.push("Closest first");
  if (f.max_price == null && !f.free_only) out.push("Under $30");
  if (!f.deals_only) out.push("With a deal");
  return out.slice(0, 3);
}

export type AskResult = {
  question: string;
  understood: string;
  steps: string[];
  filters: AskFilters;
  picks: { card: AnyCard; why: string }[];
  summary: string;
  follow_ups: string[];
  relaxed: boolean;
};

/**
 * Answer a question. `previous` is the earlier answer's filters, which a
 * question that only narrows keeps. `exact` skips reading the question and
 * searches with these filters as they are (the app took one off).
 */
export async function askWha(
  question: string,
  previous: AskFilters | null,
  base: FeedQuery,
  area: string,
  now = new Date(),
  exact: AskFilters | null = null,
): Promise<AskResult> {
  const filters = tidyFilters(exact ? redescribe(exact, area) : parseAsk(question, previous, area, now, base.tz));
  const hits = filters.keywords.length ? await searchListings(filters.keywords) : null;

  // Loosen step by step when nothing matches: drop the words, then the day;
  // last of all, show what's popular nearby.
  let relax: 0 | 1 | 2 = 0;
  let found = await search(base, filters, hits, 0);
  if (!found.cards.length && filters.keywords.length) found = await search(base, filters, hits, (relax = 1));
  if (!found.cards.length && (filters.lens !== "any" || filters.dates)) found = await search(base, filters, hits, (relax = 2));
  const popular = !found.cards.length && found.popular.length > 0;
  if (popular) relax = 2;
  const picks = (popular ? found.popular : found.cards).slice(0, Math.min(MAX_PICKS, CANDIDATES)).map((card) => ({ card, why: whyOf(card).slice(0, 220) }));

  const topic = filters.understood.split(" · ")[0];
  const what = filters.tab === "events" ? "events" : filters.tab === "services" ? "services" : "events and services";
  const summary = !picks.length
    ? "I couldn’t find anything for that near you. Try different words or a wider area."
    : relax
      ? `Nothing matched “${topic}” exactly, so here’s what’s close.`
      : picks.length === 1
        ? `Here’s the best match for ${topic}.`
        : `Here are ${picks.length} good matches for ${topic}.`;
  return {
    question,
    understood: filters.understood,
    steps: [
      `Understood: ${filters.understood}`,
      `Searching ${what} near ${area}`,
      relax ? "Nothing matched exactly, so looking a little wider" : "Checking dates, prices, reviews and deals",
      `Picked ${picks.length} ${picks.length === 1 ? "match" : "matches"}`,
    ],
    filters,
    picks,
    summary,
    follow_ups: followUps(filters),
    relaxed: relax > 0,
  };
}
