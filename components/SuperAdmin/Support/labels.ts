import type { Tone } from "../console/ui";
import type { RelatedType, TicketPriority, TicketStatus } from "./api";

export const STATUS: Record<TicketStatus, { label: string; tone: Tone }> = {
  open: { label: "Open", tone: "amber" },
  waiting: { label: "Waiting on them", tone: "blue" },
  solved: { label: "Solved", tone: "green" },
};

export const PRIORITY: Record<TicketPriority, { label: string; tone: Tone }> = {
  high: { label: "High", tone: "amber" },
  normal: { label: "Normal", tone: "navy" },
  low: { label: "Low", tone: "grey" },
};

export const CATEGORY: Record<string, string> = {
  booking: "Booking",
  payment: "Payment",
  account: "Account",
  business_listing: "Business listing",
  other: "Other",
};

/** Where in the console a linked thing lives. Only businesses open on the exact row. */
export const RELATED: Record<RelatedType, { label: string; href: (id: string) => string; link: string; exact: boolean }> = {
  booking: { label: "Service booking", href: () => "/super-admin/bookings", link: "Open Bookings & orders", exact: false },
  ticket_order: { label: "Ticket order", href: () => "/super-admin/bookings", link: "Open Bookings & orders", exact: false },
  business: { label: "Business", href: (id) => `/super-admin/businesses?highlight=${id}`, link: "Open the business", exact: true },
  event: { label: "Event", href: () => "/super-admin/events", link: "Open Events", exact: false },
};

// The console shows every time in Sydney time, wherever the admin is.
const fmt = new Intl.DateTimeFormat("en-AU", {
  timeZone: "Australia/Sydney",
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});
export const dayTime = (iso: string) => fmt.format(new Date(iso));

/** "3 hours", "2 days": how long since a time. */
export function since(iso: string, now: number): string {
  const mins = Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60000));
  if (mins < 1) return "Under a minute";
  if (mins < 60) return `${mins} min`;
  const hours = Math.floor(mins / 60);
  if (hours < 48) return `${hours} hour${hours === 1 ? "" : "s"}`;
  const days = Math.floor(hours / 24);
  return `${days} days`;
}

/** A length of time in minutes, in words. */
export function duration(minutes: number): string {
  if (minutes < 1) return "Under a minute";
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h < 48) return m ? `${h} h ${m} min` : `${h} h`;
  return `${Math.round(minutes / 1440)} days`;
}
