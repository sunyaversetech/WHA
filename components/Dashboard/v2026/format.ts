// Small formatting helpers shared by the 2026 business dashboard screens.

export const money = (v: number | null | undefined, cents = false) => {
  const n = Number(v ?? 0);
  return (
    "A$" +
    n.toLocaleString("en-AU", {
      minimumFractionDigits: cents || n % 1 ? 2 : 0,
      maximumFractionDigits: 2,
    })
  );
};

export const initials = (name?: string | null) =>
  (name ?? "")
    .replace(/[^A-Za-z ]/g, "")
    .split(" ")
    .filter(Boolean)
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase() || "?";

/** YYYY-MM-DD for a date in the browser's own time zone. */
export const ymd = (d: Date) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
};

export const addDays = (d: Date, n: number) => {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
};

/** Monday of the week that holds `d`. */
export const mondayOf = (d: Date) => {
  const x = new Date(d);
  const dow = (x.getDay() + 6) % 7;
  x.setDate(x.getDate() - dow);
  x.setHours(0, 0, 0, 0);
  return x;
};

/** "Sun 6 Dec" from a YYYY-MM-DD string (read as a calendar day, not UTC). */
export const dayLabel = (date: string, opts: Intl.DateTimeFormatOptions = { weekday: "short", day: "numeric", month: "short" }) => {
  const [y, m, d] = date.split("-").map(Number);
  if (!y || !m || !d) return date;
  return new Date(y, m - 1, d).toLocaleDateString("en-AU", opts);
};

export const dateTime = (iso?: string | Date | null) =>
  iso
    ? new Date(iso).toLocaleString("en-AU", {
        weekday: "short",
        day: "numeric",
        month: "short",
        hour: "numeric",
        minute: "2-digit",
      })
    : "—";

export const shortDate = (iso?: string | Date | null) =>
  iso
    ? new Date(iso).toLocaleDateString("en-AU", {
        day: "numeric",
        month: "short",
        year: "numeric",
      })
    : "—";

export const ago = (iso?: string | Date | null) => {
  if (!iso) return "";
  const s = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} hr${h === 1 ? "" : "s"} ago`;
  const d = Math.round(h / 24);
  if (d < 14) return `${d} day${d === 1 ? "" : "s"} ago`;
  const w = Math.round(d / 7);
  if (d < 60) return `${w} weeks ago`;
  return shortDate(iso);
};

export const greeting = (d = new Date()) => {
  const h = d.getHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
};

// ---- status pills: the design's four tones ----
export type Tone = "green" | "amber" | "red" | "blue" | "grey" | "neutral";

export const TONE_CLASS: Record<Tone, string> = {
  green: "bg-[#E7F6EE] text-[#1C7A45]",
  amber: "bg-[#FFF4E0] text-[#B26A00]",
  red: "bg-[#FDECEC] text-[#A32222]",
  blue: "bg-wha-ice-2 text-wha-blue-dark",
  grey: "bg-[#F1F4F9] text-wha-muted",
  neutral: "bg-[#F1F4F9] text-wha-ink-2",
};

const BOOKING_STATUS: Record<string, [string, Tone]> = {
  pending: ["Pending", "amber"],
  confirmed: ["Confirmed", "blue"],
  rescheduled: ["Moved", "blue"],
  arrived: ["Checked in", "green"],
  completed: ["Completed", "green"],
  cancelled: ["Cancelled", "grey"],
  no_show: ["No-show", "amber"],
  refunded: ["Refunded", "grey"],
};

export const bookingStatus = (status: string, isRequest = false): [string, Tone] => {
  if (status === "pending" && isRequest) return ["Request", "amber"];
  return BOOKING_STATUS[status] ?? [status ? status[0].toUpperCase() + status.slice(1).replace(/_/g, " ") : "—", "neutral"];
};
