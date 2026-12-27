import * as chrono from "chrono-node";
import * as z from "zod/v4";
import { FEED_CATEGORIES, mapCategory, type FeedCategoryKey } from "./feedCategories";
import { addDays, fmtDay, localDate, localHour } from "./feedTime";

// Ask WHA reads a question with rules, not a language model: dates with
// chrono-node ("tomorrow", "next Friday", "12 Jan"), then free, deals, a top
// price and a sort from set words, then whatever is left as search words.
// Words that name a category ("kids", "barber", "yoga") also pick it.

const CATEGORY_KEYS = FEED_CATEGORIES.map((c) => c.key) as [FeedCategoryKey, ...FeedCategoryKey[]];
const LOCAL_DATE = /^\d{4}-\d{2}-\d{2}$/;

export const AskFiltersSchema = z.object({
  understood: z.string(),
  tab: z.enum(["all", "events", "services"]),
  /** today (incl. tonight), weekend (this Saturday-Sunday), or any time ahead. */
  lens: z.enum(["today", "weekend", "any"]),
  /** Other days ("tomorrow", "next week"): local dates, both included. Wins over `lens`. */
  dates: z
    .object({ from: z.string().regex(LOCAL_DATE), to: z.string().regex(LOCAL_DATE), label: z.string().max(40) })
    .nullable()
    .optional(),
  categories: z.array(z.enum(CATEGORY_KEYS)),
  free_only: z.boolean(),
  in_app_only: z.boolean(),
  deals_only: z.boolean(),
  max_price: z.number().nullable(),
  sort: z.enum(["rec", "soon", "near", "rate", "cheap"]),
  /** The search words left once dates and the rest are taken out. */
  keywords: z.array(z.string()),
});
export type AskFilters = z.infer<typeof AskFiltersSchema>;

export const MAX_KEYWORDS = 6;

const EMPTY: AskFilters = {
  understood: "",
  tab: "all",
  lens: "any",
  dates: null,
  categories: [],
  free_only: false,
  in_app_only: false,
  deals_only: false,
  max_price: null,
  sort: "rec",
  keywords: [],
};

// Words that say nothing about what to look for.
const STOP = new Set(
  (
    "a an the and or but of in on at to for from with by as is are was be been am do does did can could would should will " +
    "i me my we us our you your it its this that these those there here some any something anything somewhere anywhere " +
    "find show give get see want wanna need looking look search searching like love please thanks hi hey hello " +
    "what whats where when which who how whos " +
    "thing things stuff activity activities event events service services place places idea ideas option options ones one " +
    "fun good nice great cool best top popular interesting " +
    "near nearby around close local me area town city " +
    "go going happening happen on open available book booking " +
    "day days date time night evening morning afternoon week month " +
    "wha australia"
  ).split(" "),
);

const WEEKDAY = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();
const monthEnd = (date: string) => {
  const [y, m] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
};
const span = (from: string, to: string) => ({ from, to, label: from === to ? fmtDay(from) : `${fmtDay(from)} – ${fmtDay(to)}` });

type When = { lens: AskFilters["lens"]; dates: AskFilters["dates"] };

/** Reads the day out of a question and takes its words out. Null when no day is named. */
function readWhen(text: string, now: Date, tz: string): { when: When; rest: string } | null {
  const today = localDate(now, tz);
  const w = WEEKDAY(today);
  const cut = (re: RegExp) => text.replace(re, " ");
  const thisSat = w === 0 ? addDays(today, -1) : addDays(today, 6 - w);

  let re = /\b(today|tonight|right now|this (morning|afternoon|evening|arvo))\b/;
  if (re.test(text)) return { when: { lens: "today", dates: null }, rest: cut(re) };
  re = /\bnext weekend\b/;
  if (re.test(text)) return { when: { lens: "any", dates: span(addDays(thisSat, 7), addDays(thisSat, 8)) }, rest: cut(re) };
  re = /\b((this|the|on the|at the|over the) )?weekend\b/;
  if (re.test(text)) return { when: { lens: "weekend", dates: null }, rest: cut(re) };
  re = /\bthis week\b/;
  if (re.test(text)) return { when: { lens: "any", dates: span(today, w === 0 ? today : addDays(today, 7 - w)) }, rest: cut(re) };
  re = /\bnext week\b/;
  if (re.test(text)) {
    const monday = addDays(today, w === 0 ? 1 : 8 - w);
    return { when: { lens: "any", dates: span(monday, addDays(monday, 6)) }, rest: cut(re) };
  }
  re = /\bthis month\b/;
  if (re.test(text)) return { when: { lens: "any", dates: span(today, monthEnd(today)) }, rest: cut(re) };
  re = /\bnext month\b/;
  if (re.test(text)) {
    const first = addDays(monthEnd(today), 1);
    return { when: { lens: "any", dates: span(first, monthEnd(first)) }, rest: cut(re) };
  }

  // Everything else: chrono, reading the person's wall clock as if it were UTC
  // so its day, month and year come back as local ones. Day before month, as
  // Australians write dates.
  const [y, m, d] = today.split("-").map(Number);
  const wall = new Date(Date.UTC(y, m - 1, d, localHour(now, tz)));
  const hit = chrono.en.GB
    .parse(text, { instant: wall, timezone: 0 }, { forwardDate: true })
    // A day, a weekday or a month: not a time alone ("at 5pm"), nor a stray short word.
    .find((r) => r.text.trim().length >= 3 && (r.start.isCertain("day") || r.start.isCertain("weekday") || r.start.isCertain("month")));
  if (!hit) return null;
  const iso = (c: chrono.ParsedComponents) =>
    `${c.get("year")}-${String(c.get("month")).padStart(2, "0")}-${String(c.get("day")).padStart(2, "0")}`;
  let from = iso(hit.start);
  let to = hit.end ? iso(hit.end) : from;
  // A month alone ("in March") means the whole month.
  if (!hit.end && !hit.start.isCertain("day") && !hit.start.isCertain("weekday") && hit.start.isCertain("month")) {
    from = `${from.slice(0, 8)}01`;
    to = monthEnd(from);
  }
  if (to < from) to = from;
  if (to < today) return null;
  if (from < today) from = today;
  const rest = text.slice(0, hit.index) + " " + text.slice(hit.index + hit.text.length);
  if (from === today && to === today) return { when: { lens: "today", dates: null }, rest };
  return { when: { lens: "any", dates: span(from, to) }, rest };
}

const FAMILY = /^(kid|kids|child|children|family|families|toddler|toddlers|baby|babies)$/;

/** The category a single word names, if any. */
function wordCategory(word: string): FeedCategoryKey | null {
  if (FAMILY.test(word)) return "family";
  const cat = mapCategory(word);
  return cat === "other" ? null : cat;
}

const categoryLabel = (key: FeedCategoryKey) => FEED_CATEGORIES.find((c) => c.key === key)?.label.toLowerCase() ?? "things to do";

/** What was understood, as short parts joined by " · ". */
function describe(f: AskFilters, topicWords: string[], area: string): string {
  const topic = topicWords.length ? topicWords.join(" ") : f.categories.length ? categoryLabel(f.categories[0]) : f.deals_only ? "deals" : "things to do";
  const when = f.dates ? f.dates.label : f.lens === "today" ? "today" : f.lens === "weekend" ? "this weekend" : null;
  return [topic, when, f.free_only ? "free" : null, f.deals_only && topic !== "deals" ? "deals" : null, f.max_price != null ? `under A$${f.max_price}` : null, `near ${area}`]
    .filter(Boolean)
    .join(" · ")
    .slice(0, 120);
}

/**
 * Turn a question into filters. A question that names something to look for
 * starts a new search; one that only narrows ("free ones", "tomorrow",
 * "under $50", "closest") changes the earlier search's filters.
 */
export function parseAsk(question: string, previous: AskFilters | null, area: string, now: Date, tz: string): AskFilters {
  let text = ` ${question.toLowerCase().replace(/[’`]/g, "'")} `;
  const mods: Partial<AskFilters> = {};
  const take = (re: RegExp) => {
    const m = re.exec(text);
    if (m) text = text.replace(re, " ");
    return m;
  };

  const under = take(/\b(?:under|below|less than|max(?:imum)?|up to|cheaper than)\s*(?:a?\$)?\s*(\d{1,5})(?:\s*(?:dollars|bucks|aud))?\b/);
  if (under) mods.max_price = Number(under[1]);
  const when = readWhen(text, now, tz);
  if (when) {
    text = when.rest;
    mods.lens = when.when.lens;
    mods.dates = when.when.dates;
  }
  if (take(/\b(free|no cost|free of charge)\b/)) mods.free_only = true;
  if (take(/\b(deals?|discounts?|offers?|specials?|on sale|coupons?|vouchers?)\b/)) mods.deals_only = true;
  if (take(/\b(closest|nearest|near me|nearby|close to me|close by)\b/)) mods.sort = "near";
  else if (take(/\b(cheapest|cheap|affordable|budget|low cost)\b/)) mods.sort = "cheap";
  else if (take(/\b(best rated|top rated|highest rated|best reviewed|best)\b/)) mods.sort = "rate";
  else if (take(/\b(soonest|earliest|coming up|upcoming)\b/)) mods.sort = "soon";
  const wantsEvents = /\b(events?|gigs?|shows?|whats on|what's on)\b/.test(text);
  const wantsServices = /\b(services?|hire|tradie|tradies)\b/.test(text);
  if (wantsEvents !== wantsServices) mods.tab = wantsEvents ? "events" : "services";

  const words = [...new Set(text.split(/[^\p{L}\p{N}']+/u).map((w) => w.replace(/^'+|'s$|'+$/g, "")).filter((w) => w.length >= 2 && !STOP.has(w) && !/^\d+(am|pm|st|nd|rd|th)?$/.test(w)))];
  const categories = [...new Set(words.map(wordCategory).filter((c): c is FeedCategoryKey => !!c))].slice(0, 3);
  const keywords = words.slice(0, MAX_KEYWORDS);

  const topic = keywords.length > 0 || categories.length > 0;
  const base = topic || !previous ? EMPTY : previous;
  const f: AskFilters = { ...base, ...mods, categories: topic ? categories : [...base.categories], keywords: topic ? keywords : [...base.keywords] };
  // A new day replaces the old one, whichever form it took.
  if (mods.lens && mods.lens !== "any") f.dates = null;
  if (f.dates) f.lens = "any";
  f.understood = describe(f, f.keywords, area);
  return f;
}

/** The search words that don't just name a category: these must be in a listing for it to match. */
export const plainWords = (f: AskFilters) => f.keywords.filter((w) => !wordCategory(w));

/** Keep filters that came back from the app within bounds (schemas can't carry limits). */
export function tidyFilters(f: AskFilters): AskFilters {
  const dates = f.dates && f.dates.to >= f.dates.from ? f.dates : null;
  return {
    ...f,
    understood: f.understood.slice(0, 120),
    lens: dates ? "any" : f.lens,
    dates,
    categories: [...new Set(f.categories)].slice(0, 3),
    max_price: f.max_price != null && f.max_price > 0 && f.max_price < 100_000 ? Math.round(f.max_price) : null,
    keywords: f.keywords
      .map((k) => k.trim().toLowerCase().replace(/[^\p{L}\p{N}' -]/gu, ""))
      .filter((k) => k.length >= 2 && k.length <= 30)
      .slice(0, MAX_KEYWORDS),
  };
}

/** The filters again with their description rewritten (after the app removes one). */
export function redescribe(f: AskFilters, area: string): AskFilters {
  return { ...f, understood: describe(f, f.keywords, area) };
}
