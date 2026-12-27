import type { FeedPlacement, PlacementTag } from "../console/types";
import type { Tone } from "../console/ui";

export const TAG_LABEL: Record<PlacementTag, string> = {
  featured: "Featured",
  new: "New",
  sponsored: "Sponsored",
  app_deal: "App deal",
};

export const TAG_OPTIONS = (Object.keys(TAG_LABEL) as PlacementTag[]).map((value) => ({ value, label: TAG_LABEL[value] }));

export function placementState(p: FeedPlacement, now: number): { label: string; tone: Tone } {
  if (!p.item) return { label: "Item missing", tone: "navy" };
  if (!p.active) return { label: "Off", tone: "grey" };
  if (p.starts_at && new Date(p.starts_at).getTime() > now) return { label: "Scheduled", tone: "blue" };
  if (p.ends_at && new Date(p.ends_at).getTime() < now) return { label: "Ended", tone: "grey" };
  return { label: "Live", tone: "green" };
}

const fmt = (iso: string) => new Date(iso).toLocaleDateString("en-AU", { day: "numeric", month: "short" });

export function dateRangeLabel(starts: string | null, ends: string | null): string {
  if (!starts && !ends) return "No end date";
  if (starts && ends) return `${fmt(starts)} – ${fmt(ends)}`;
  if (starts) return `From ${fmt(starts)}`;
  return `Until ${fmt(ends!)}`;
}

export function citiesLabel(cities: string[]): string {
  if (!cities.length) return "All cities";
  return cities.map((c) => c.replace(/\b\w/g, (m) => m.toUpperCase())).join(", ");
}

/** "YYYY-MM-DD" for a date input, in local time. */
export function toDateInput(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** A date input value as ISO: start of that day, or its end for an end date. */
export function fromDateInput(v: string, endOfDay = false): string | null {
  if (!v) return null;
  const d = new Date(`${v}T${endOfDay ? "23:59:59" : "00:00:00"}`);
  return isNaN(d.getTime()) ? null : d.toISOString();
}

export function parseCities(v: string): string[] {
  return v
    .split(",")
    .map((c) => c.trim())
    .filter(Boolean);
}
