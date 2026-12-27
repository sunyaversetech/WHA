import { formatDistanceToNowStrict } from "date-fns";
import type { AdminBusiness, BusinessStatus } from "./types";

export const num = (v: number) => v.toLocaleString("en-AU");

export function initials(name?: string | null): string {
  const words = (name ?? "")
    .replace(/[^A-Za-z0-9 ]/g, " ")
    .split(" ")
    .filter(Boolean);
  return (words.map((w) => w[0]).join("").slice(0, 2) || "?").toUpperCase();
}

export function ago(date?: string | Date | null): string {
  if (!date) return "—";
  const d = new Date(date);
  if (isNaN(d.getTime())) return "—";
  return formatDistanceToNowStrict(d, { addSuffix: true });
}

export function shortDate(date?: string | Date | null): string {
  if (!date) return "—";
  const d = new Date(date);
  if (isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" });
}

export function monthYear(date?: string | Date | null): string {
  if (!date) return "—";
  const d = new Date(date);
  if (isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-AU", { month: "short", year: "numeric" });
}

/** Status of a business. Very old records may predate `status`; `verified` mirrors live. */
export function businessStatus(b: AdminBusiness): BusinessStatus {
  return b.status ?? (b.verified ? "live" : "in_review");
}

export const STATUS_LABEL: Record<BusinessStatus, string> = {
  draft: "Draft",
  in_review: "In review",
  live: "Live",
  rejected: "Rejected",
  closed: "Closed",
};

export function businessCity(b: { city?: string; city_name?: string }): string {
  const c = (b.city_name || b.city || "").trim();
  return c ? c.replace(/\b\w/g, (m) => m.toUpperCase()) : "—";
}

export function businessCategory(b: AdminBusiness): string {
  return b.categories?.[0] || b.business_category || "—";
}

/** When a business asked to be verified (falls back to when it was created). */
export function submittedAt(b: AdminBusiness): string | undefined {
  return b.verification?.submitted_at || b.createdAt || undefined;
}
