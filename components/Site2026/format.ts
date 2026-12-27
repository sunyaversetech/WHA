// Small, pure helpers that turn the site's real event / business / deal
// records into the labels the 2026 design shows. No React, no browser APIs:
// safe to call from server components (the home page) and client components
// alike. Nothing here invents data — when a value isn't stored, the helper
// returns null/"" and the caller leaves that part of the card out.

import {
  getEventCalendarDate,
  getEventLocalDate,
  formatEventDisplayTime,
} from "@/lib/event-date";


export const CITY_OPTIONS = [
  "Sydney",
  "Melbourne",
  "Brisbane",
  "Perth",
  "Canberra",
  "Adelaide",
  "Hobart",
  "Darwin",
] as const;

export function nameSlug(name: string | null | undefined): string {
  return (name ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

export function titleCase(s: string | null | undefined): string {
  return (s ?? "").replace(/\b\w/g, (c) => c.toUpperCase());
}

export function money(n: number): string {
  return `A$${Number.isInteger(n) ? n : n.toFixed(2)}`;
}

export function money2(n: number): string {
  return `A$${n.toFixed(2)}`;
}

/* ───────────── events ───────────── */

export function eventHref(e: any): string {
  return `/events/${e?.slug ?? ""}`;
}

/** e.g. "Sat 12 Dec · 4:00 pm", or "Date TBA" */
export function eventWhen(e: any): string {
  const d = getEventLocalDate(e?.dateRange?.from);
  if (!d) return "Date TBA";
  const day = new Intl.DateTimeFormat("en-AU", {
    weekday: "short",
    day: "numeric",
    month: "short",
  }).format(d);
  const time = formatEventDisplayTime(e?.startTime);
  return time ? `${day} · ${time}` : day;
}

export function eventDateOnly(e: any): string | null {
  const d = getEventLocalDate(e?.dateRange?.from);
  if (!d) return null;
  return new Intl.DateTimeFormat("en-AU", {
    weekday: "short",
    day: "numeric",
    month: "short",
  }).format(d);
}

export function eventVenue(e: any): string {
  if (e?.location_tba) return "Venue TBA";
  return e?.venue || e?.location || "Venue TBA";
}

/** Cheapest released ticket price, or the single ticket_price; null if none. */
export function eventPriceFrom(e: any): number | null {
  const prices = (Array.isArray(e?.options) ? e.options : [])
    .map((o: any) => (o?.price != null ? Number(o.price) : null))
    .filter((p: number | null): p is number => p != null && !isNaN(p));
  if (prices.length) return Math.min(...prices);
  if (e?.ticket_price != null && !isNaN(Number(e.ticket_price))) return Number(e.ticket_price);
  return null;
}

export function eventIsFree(e: any): boolean {
  if (e?.price_category === "registration") return true;
  if (e?.price_category === "paid") {
    const p = eventPriceFrom(e);
    return p === 0;
  }
  return false;
}

/** Price line shown on cards: "Free", "From A$35", "Tickets elsewhere" or "". */
export function eventPriceLabel(e: any): string {
  if (e?.price_category === "registration") return "Free";
  const p = eventPriceFrom(e);
  if (e?.price_category === "external") return p != null && p > 0 ? `From ${money(p)}` : "Tickets elsewhere";
  if (p == null) return "";
  return p === 0 ? "Free" : `From ${money(p)}`;
}

/** Badge for events whose tickets aren't sold on WHA (design: "Tickets elsewhere"). */
export function eventBadge(e: any): string | null {
  if (e?.price_category === "external") return "Tickets elsewhere";
  if (e?.price_category === "registration") return "Free entry";
  return null;
}

/** YYYY-MM-DD of the event's first day, or null. */
export function eventDay(e: any): string | null {
  return getEventCalendarDate(e?.dateRange?.from);
}

function ymd(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Today and the coming weekend (or what's left of this one) as YYYY-MM-DD. */
export function dayWindows(now = new Date()) {
  const today = ymd(now);
  const dow = now.getDay(); // 0 Sun … 6 Sat
  const sat = new Date(now);
  if (dow === 0) sat.setDate(now.getDate() - 1);
  else sat.setDate(now.getDate() + (6 - dow));
  const sun = new Date(sat);
  sun.setDate(sat.getDate() + 1);
  const weekendFrom = dow === 0 || dow === 6 ? today : ymd(sat);
  return { today, weekendFrom, weekendTo: ymd(sun) };
}

/** True when the event runs on any day in [from, to] (inclusive, YYYY-MM-DD). */
export function eventOverlaps(e: any, from: string, to: string): boolean {
  const start = eventDay(e);
  if (!start) return false;
  const end = getEventCalendarDate(e?.dateRange?.to) ?? start;
  return start <= to && end >= from;
}

/* ───────────── businesses ───────────── */

export function businessName(b: any): string {
  return b?.business_name || b?.name || "Business";
}

export function businessHref(b: any): string {
  return `/businesses/${b?.slug || nameSlug(businessName(b))}`;
}

export function businessArea(b: any): string {
  const city = b?.city === "other" ? b?.city_name : b?.city || b?.city_name;
  return titleCase(city ?? "");
}

export function businessRating(b: any): { avg: number; count: number } | null {
  const reviews: any[] = Array.isArray(b?.reviews) ? b.reviews : [];
  const rated = reviews.filter((r) => typeof r?.rating === "number");
  if (!rated.length) return null;
  const avg = rated.reduce((a, r) => a + r.rating, 0) / rated.length;
  return { avg, count: rated.length };
}

export function businessPriceFrom(b: any): number | null {
  const prices = (Array.isArray(b?.services) ? b.services : [])
    .filter((s: any) => s?.is_active)
    .map((s: any) => s?.base_price)
    .filter((p: any): p is number => typeof p === "number");
  return prices.length ? Math.min(...prices) : null;
}

export function businessCategory(b: any): string {
  return titleCase(b?.business_category || b?.category || "");
}

export function businessImage(b: any): string | null {
  return b?.image || (Array.isArray(b?.venue_images) ? b.venue_images[0] : null) || null;
}

/** "★ 4.8 (212)" or "" when the business has no reviews yet. */
export function ratingLabel(b: any): string {
  const r = businessRating(b);
  return r ? `★ ${r.avg.toFixed(1)} (${r.count})` : "";
}

/* ───────────── deals ───────────── */

export function dealHref(d: any): string {
  return `/deals/${d?.slug || d?._id || ""}`;
}
