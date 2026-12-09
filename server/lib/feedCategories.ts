// The one category list shared by events and businesses in the app's What's On
// feed (filter sheet, collections, card icons). Events, businesses and deals
// each store their own free-form category text (the website's event form,
// the website's business categories, the app's add-business list, an "Other"
// typed by hand); these helpers map any of them onto one of these keys.

export const FEED_CATEGORIES = [
  { key: "music", label: "Music & nightlife" },
  { key: "arts", label: "Arts & culture" },
  { key: "food", label: "Food & drink" },
  { key: "family", label: "Family & kids" },
  { key: "sports", label: "Sports & fitness" },
  { key: "festivals", label: "Festivals & celebrations" },
  { key: "community", label: "Community" },
  { key: "beauty", label: "Beauty & wellness" },
  { key: "home", label: "Home & cleaning" },
  { key: "lessons", label: "Lessons & classes" },
  { key: "photography", label: "Photography" },
  { key: "religious", label: "Religious & spiritual" },
] as const;

export type FeedCategoryKey = (typeof FEED_CATEGORIES)[number]["key"] | "other";

const KEYS = new Set<string>(FEED_CATEGORIES.map((c) => c.key));
const BY_LABEL = new Map<string, FeedCategoryKey>(FEED_CATEGORIES.map((c) => [c.label.toLowerCase(), c.key]));

export function isFeedCategory(key: string): key is FeedCategoryKey {
  return KEYS.has(key);
}

export function categoryLabel(key: FeedCategoryKey): string {
  return FEED_CATEGORIES.find((c) => c.key === key)?.label ?? "Other";
}

/**
 * Exact names used today, lower-cased: the website's event form, the website's
 * business categories (lib/data/business-categories.ts) and the app's
 * add-business list (BIZ_CATEGORIES). Anything else falls through to keywords.
 */
const EXACT: Record<string, FeedCategoryKey> = {
  // Website event form
  concert: "music",
  concerts: "music",
  festival: "festivals",
  "educational seminar": "lessons",
  "cultural event": "arts",
  "food event": "food",
  // Website business categories
  barber: "beauty",
  "event-organizer": "festivals",
  "travel and tours": "other",
  "food truck": "food",
  catering: "food",
  restaurant: "food",
  cleaning: "home",
  electrician: "home",
  painter: "home",
  plumber: "home",
  "driving school": "lessons",
  consultancy: "other",
  health: "beauty",
  wedding: "festivals",
  "social club": "community",
  automotive: "home",
  removalists: "home",
  retails: "other",
  "kayak-rentals": "sports",
  "bike-rentals": "sports",
  "ski-rentals": "sports",
  "boat-rentals": "sports",
  "surfboard-rentals": "sports",
  "scooter-rentals": "sports",
  "car-rentals": "other",
  "camper-van-rentals": "other",
  "equipment-rentals": "other",
  // App add-business list (the rest match a feed label exactly)
  "hair & barber": "beauty",
  "home services": "home",
  "music & events": "music",
  // Short forms seen in stored data
  beauty: "beauty",
  food: "food",
  photography: "photography",
};

/** Keyword rules for free text ("Other" categories, event category names). First match wins. */
const KEYWORDS: [RegExp, FeedCategoryKey][] = [
  [/\b(puja|pujari|temple|church|mosque|gurdwara|prayer|spiritual|relig|bhajan|kirtan|meditat)/, "religious"],
  [/\b(photo|video|film ?maker|camera|portrait)/, "photography"],
  [/\b(kid|child|family|famil|holiday program|playgroup|toddler|baby)/, "family"],
  [/\b(music|concert|gig|band|dj|jazz|karaoke|nightlife|club night|live show|singer|choir)/, "music"],
  [/\b(festival|celebrat|wedding|mehndi|henna|party|parties|diwali|dashain|tihar|teej|holi|new year|christmas|carol|mela)/, "festivals"],
  [/\b(food|drink|restaurant|cafe|café|coffee|bakery|dining|dinner|lunch|brunch|cater|momo|dumpling|grill|bbq|pizza|bar\b|wine|beer|cider|market|street food|cook)/, "food"],
  [/\b(art|arts|culture|cultural|dance|theatre|theater|comedy|poetry|paint(ing)?\b|craft|gallery|museum|cinema|screening|tattoo)/, "arts"],
  [/\b(sport|fitness|gym|yoga|pilates|tennis|football|soccer|cricket|run|running|swim|martial|boxing|cycling|hike|hiking|trainer|training)/, "sports"],
  [/\b(lesson|class|tutor|tuition|school|course|workshop|seminar|coaching|learn|language|education)/, "lessons"],
  [/\b(beauty|wellness|hair|barber|salon|nail|brow|lash|makeup|make-up|massage|spa|skin|facial|health|physio)/, "beauty"],
  [/\b(clean|home|garden|handyman|repair|plumb|electric|painter|removal|pest|car detailing|detailing|mow)/, "home"],
  [/\b(community|meetup|meet-up|social|network|volunteer|charity|fundrais)/, "community"],
];

/** Map one stored category string onto a feed category. */
export function mapCategory(text: string | null | undefined): FeedCategoryKey {
  const t = (text ?? "").trim().toLowerCase();
  if (!t) return "other";
  if (BY_LABEL.has(t)) return BY_LABEL.get(t)!;
  if (EXACT[t]) return EXACT[t];
  for (const [re, key] of KEYWORDS) if (re.test(t)) return key;
  return "other";
}

/** An event's category: its "Others" name first (it says more), then the category. */
export function eventCategory(e: { category?: string | null; category_name?: string | null }): FeedCategoryKey {
  const cat = (e.category ?? "").trim();
  if (/^others?$/i.test(cat) || !cat) return mapCategory(e.category_name);
  return mapCategory(cat);
}

/** A business's categories in its own order, mapped and de-duplicated ("other" left out unless alone). */
export function businessCategories(b: { categories?: string[] | null; business_category?: string | null }): FeedCategoryKey[] {
  const raw = b.categories?.length ? b.categories : b.business_category ? [b.business_category] : [];
  const keys = [...new Set(raw.map(mapCategory))];
  const known = keys.filter((k) => k !== "other");
  return known.length ? known : ["other"];
}

/** Readable type for a card ("Concert", "Barber"): what the owner typed, tidied. */
export function displayType(text: string | null | undefined, fallback: FeedCategoryKey): string {
  const t = (text ?? "").trim();
  if (!t || /^others?$/i.test(t)) return categoryLabel(fallback);
  const pretty = t.replace(/[-_]+/g, " ").replace(/\s+/g, " ");
  return pretty.charAt(0).toUpperCase() + pretty.slice(1);
}

/**
 * Parse the `cats` query parameter: comma-separated keys or labels. Returns
 * null when any entry is not a known category.
 */
export function parseCategoryParam(raw: string | null): FeedCategoryKey[] | null {
  if (!raw || !raw.trim()) return [];
  const out: FeedCategoryKey[] = [];
  for (const part of raw.split(",")) {
    const p = part.trim().toLowerCase();
    if (!p) continue;
    const key = KEYS.has(p) ? (p as FeedCategoryKey) : BY_LABEL.get(p);
    if (!key) return null;
    if (!out.includes(key)) out.push(key);
  }
  return out;
}
