// Small formatting helpers for business websites.
import type { EmbedService } from "@/components/Embed/EmbedBooking";
import { MEDIA_HOSTS, isMediaUrl } from "@/lib/site/sections";

/** How a business category reads in a sentence ("local {{category}}"). */
const CATEGORY_WORDS: Record<string, string> = {
  barber: "barber",
  "event-organizer": "event organiser",
  "travel and tours": "tour operator",
  "food truck": "food truck",
  catering: "caterer",
  restaurant: "restaurant",
  cleaning: "cleaner",
  electrician: "electrician",
  painter: "painter",
  plumber: "plumber",
  "driving school": "driving school",
  consultancy: "consultant",
  health: "health practice",
  wedding: "wedding venue",
  "social club": "club",
  automotive: "mechanic",
  removalists: "removalist",
  retails: "shop",
  "kayak-rentals": "kayak hire",
  "bike-rentals": "bike hire",
  "car-rentals": "car hire",
  "ski-rentals": "ski hire",
  "camper-van-rentals": "campervan hire",
  "boat-rentals": "boat hire",
  "surfboard-rentals": "surfboard hire",
  "scooter-rentals": "scooter hire",
  "equipment-rentals": "equipment hire",
};

export const categoryWord = (category: string | null) => CATEGORY_WORDS[(category ?? "").toLowerCase()] ?? "business";

const money = (n: number) => `A$${(Math.round(n * 100) / 100).toFixed(2).replace(/\.00$/, "")}`;

/** The same price wording as the booking form. */
export function priceLabel(s: Pick<EmbedService, "price" | "price_type">): string {
  if (s.price_type === "Free" || s.price <= 0) return "Free";
  if (s.price_type === "Custom") return "Price on request";
  return `${s.price_type === "From" ? "From " : ""}${money(s.price)}`;
}

export function durationLabel(s: Pick<EmbedService, "duration" | "open_ended">): string | null {
  if (s.open_ended || !s.duration) return null;
  const h = Math.floor(s.duration / 60);
  const m = s.duration % 60;
  return [h ? `${h} h` : "", m ? `${m} min` : ""].filter(Boolean).join(" ");
}

/** "13:30" or "1:30 PM" → "1:30 pm". */
export function timeLabel(hhmm: string): string {
  const twelve = hhmm.trim().match(/^(\d{1,2})(?::(\d{2}))?\s*([ap])\.?m\.?$/i);
  if (twelve) return `${Number(twelve[1])}:${twelve[2] ?? "00"} ${twelve[3].toLowerCase()}m`;
  const [hStr, mStr = "00"] = hhmm.split(":");
  const h = Number(hStr);
  if (!Number.isFinite(h)) return hhmm;
  const suffix = h >= 12 ? "pm" : "am";
  return `${h % 12 || 12}:${mStr.padStart(2, "0")} ${suffix}`;
}

export const DAY_ORDER = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

export function mapsUrl(address: string, lat: number | null, lng: number | null): string | null {
  if (lat != null && lng != null) return `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
  return address ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}` : null;
}

/** An Instagram handle or URL → its profile URL. */
export function instagramUrl(raw: string): string | null {
  const v = raw.trim();
  if (!v) return null;
  if (/^https?:\/\//i.test(v)) return /instagram\.com/i.test(v) ? v : null;
  const handle = v.replace(/^@/, "").replace(/[^A-Za-z0-9._]/g, "");
  return handle ? `https://www.instagram.com/${handle}/` : null;
}

export const telHref = (phone: string) => {
  const digits = phone.replace(/[^\d+]/g, "");
  return digits ? `tel:${digits}` : null;
};

/** Only images next/image can serve. */
export const usableImages = (list: string[]) => list.filter((u) => isMediaUrl(u, MEDIA_HOSTS));
