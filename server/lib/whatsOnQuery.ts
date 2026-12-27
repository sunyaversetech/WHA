import { CITY_COORDS, isWithinAustralia } from "@/components/ResuableComponents/LocationSearch/city-coords";
import { parseCategoryParam, type FeedCategoryKey } from "./feedCategories";
import { auTimeZone, DEFAULT_TZ, isValidTimeZone, type Lens } from "./feedTime";

// Query parameters of GET /api/mobile/v1/whats-on and its collection route.

export type FeedTab = "all" | "events" | "services";
export type FeedSort = "rec" | "soon" | "near" | "rate";

export type FeedQuery = {
  lat: number;
  lng: number;
  /** Lower-case city used to place items that have no coordinates; null when unknown. */
  city: string | null;
  tz: string;
  radius_km: number;
  tab: FeedTab;
  lens: Lens;
  sort: FeedSort;
  cats: FeedCategoryKey[];
  free: boolean;
  in_app: boolean;
  q: string;
  /** Ask WHA: exact local dates (both included) in place of the lens. */
  dates?: { from: string; to: string };
  /**
   * Ask WHA: listings a word search matched, best first. An item passes when
   * it is one of these, or is in one of `cats`; `q` is not used.
   */
  hits?: { events: string[]; services: string[] };
};

export const DEFAULT_RADIUS_KM = 50;
export const MAX_RADIUS_KM = 200;

/** Cities the app offers, plus the website's list. Coordinates are [lat, lng]. */
const FEED_CITIES: Record<string, [number, number]> = {
  ...CITY_COORDS,
  newcastle: [-32.9283, 151.7817],
  "gold coast": [-28.0167, 153.4],
  wollongong: [-34.4278, 150.8931],
  geelong: [-38.1499, 144.3617],
};

export function cityCoords(name: string): [number, number] | null {
  return FEED_CITIES[name.trim().toLowerCase().replace(/\s+/g, " ")] ?? null;
}

function nearestCity(lat: number, lng: number): string | null {
  let best: string | null = null;
  let bestKm = 80;
  for (const [name, [clat, clng]] of Object.entries(FEED_CITIES)) {
    const r = Math.PI / 180;
    const x =
      Math.sin(((clat - lat) * r) / 2) ** 2 +
      Math.cos(lat * r) * Math.cos(clat * r) * Math.sin(((clng - lng) * r) / 2) ** 2;
    const d = 2 * 6371 * Math.asin(Math.sqrt(x));
    if (d < bestKm) {
      bestKm = d;
      best = name;
    }
  }
  return best;
}

export type QueryError = { message: string; field: string; code: string; meta?: Record<string, unknown> };

const TABS: FeedTab[] = ["all", "events", "services"];
const LENSES: Lens[] = ["today", "weekend", "any"];
const SORTS: FeedSort[] = ["rec", "soon", "near", "rate"];

function flag(v: string | null): boolean | null {
  if (v == null || v === "" || v === "0" || v === "false") return false;
  if (v === "1" || v === "true") return true;
  return null;
}

/** Read and check the query. Location is required: lat and lng, or a city. */
export function parseFeedQuery(sp: URLSearchParams): { query: FeedQuery } | { error: QueryError } {
  const bad = (field: string, message: string, code = "INVALID_PARAM", meta?: Record<string, unknown>) => ({
    error: { field, message, code, meta },
  });

  const latRaw = sp.get("lat");
  const lngRaw = sp.get("lng");
  const cityRaw = (sp.get("city") ?? "").trim();
  if (cityRaw.length > 60) return bad("city", "City is too long");
  let lat: number;
  let lng: number;
  let city: string | null = cityRaw ? cityRaw.toLowerCase().replace(/\s+/g, " ") : null;
  if (latRaw != null || lngRaw != null) {
    lat = Number(latRaw);
    lng = Number(lngRaw);
    if (latRaw == null || lngRaw == null || latRaw === "" || lngRaw === "" || !Number.isFinite(lat) || !Number.isFinite(lng)) {
      return bad("lat", "Send both lat and lng as numbers", "INVALID_LOCATION");
    }
    if (!isWithinAustralia(lat, lng)) return bad("lat", "What's On covers places in Australia", "LOCATION_OUTSIDE_AU");
    if (!city) city = nearestCity(lat, lng);
  } else if (city) {
    const c = cityCoords(city);
    if (!c) {
      return bad("city", "Unknown city: send lat and lng instead", "UNKNOWN_CITY", {
        cities: Object.keys(FEED_CITIES).map((n) => n.replace(/\b\w/g, (x) => x.toUpperCase())),
      });
    }
    [lat, lng] = c;
  } else {
    return bad("lat", "Send lat and lng, or a city", "LOCATION_REQUIRED");
  }
  // About 1 km of rounding, so nearby viewers share cached results.
  lat = Math.round(lat * 100) / 100;
  lng = Math.round(lng * 100) / 100;

  const tzRaw = sp.get("tz");
  if (tzRaw && !isValidTimeZone(tzRaw)) return bad("tz", "Unknown time zone");
  const tz = tzRaw || auTimeZone(lat, lng) || DEFAULT_TZ;

  const radiusRaw = sp.get("radius_km");
  let radius_km = DEFAULT_RADIUS_KM;
  if (radiusRaw != null && radiusRaw !== "") {
    radius_km = Number(radiusRaw);
    if (!Number.isInteger(radius_km) || radius_km < 1 || radius_km > MAX_RADIUS_KM) {
      return bad("radius_km", `radius_km must be a whole number from 1 to ${MAX_RADIUS_KM}`);
    }
  }

  const tab = (sp.get("tab") || "all") as FeedTab;
  if (!TABS.includes(tab)) return bad("tab", `tab must be one of ${TABS.join(", ")}`);
  const lens = (sp.get("lens") || "any") as Lens;
  if (!LENSES.includes(lens)) return bad("lens", `lens must be one of ${LENSES.join(", ")}`);
  const sort = (sp.get("sort") || "rec") as FeedSort;
  if (!SORTS.includes(sort)) return bad("sort", `sort must be one of ${SORTS.join(", ")}`);

  const cats = parseCategoryParam(sp.get("cats"));
  if (!cats) return bad("cats", "Unknown category in cats", "UNKNOWN_CATEGORY");

  const free = flag(sp.get("free"));
  if (free == null) return bad("free", "free must be true or false");
  const in_app = flag(sp.get("in_app") ?? sp.get("inApp"));
  if (in_app == null) return bad("in_app", "in_app must be true or false");

  const q = (sp.get("q") ?? "").trim().replace(/\s+/g, " ");
  if (q.length > 80) return bad("q", "Search is too long (80 characters at most)");

  return { query: { lat, lng, city, tz, radius_km, tab, lens, sort, cats, free, in_app, q } };
}

/** True when nothing narrows the feed: the curated What's On page. */
export function isCurated(q: FeedQuery): boolean {
  return q.tab === "all" && q.sort === "rec" && q.lens === "any" && !q.cats.length && !q.free && !q.in_app && !q.q && !q.dates && !q.hits;
}
