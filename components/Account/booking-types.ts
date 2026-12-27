// Shapes and formatting for the "Bookings & tickets" tab.

import { getEventLocalDate, formatEventDisplayTime } from "@/lib/event-date";

/** One row of GET /api/bookings/user. */
export interface BookingRecord {
  _id: string;
  start_time: string;
  end_time: string;
  duration: number;
  status: string;
  total_price: number;
  currency: string;
  payment_status: string;
  business_id: string;
  notes?: string;
  service_id: {
    _id: string;
    name: string;
    base_price: number;
    duration_type?: "fixed" | "not_fixed";
    base_duration: number;
  } | null;
  employee_id: { _id: string; name: string } | null;
  business: { _id: string; business_name: string; image?: string } | null;
}

export const ACTIVE_BOOKING_STATUSES = ["pending", "confirmed", "rescheduled"];

export const BOOKING_STATUS_LABEL: Record<string, string> = {
  pending: "Waiting for the business to confirm",
  confirmed: "Confirmed",
  rescheduled: "Confirmed · new time",
  arrived: "Checked in",
  completed: "Completed",
  cancelled: "Cancelled",
  no_show: "Missed",
  refunded: "Refunded",
};

/** Same reference the app and emails show (server/lib/bookingTerms.ts bookingRef). */
export const bookingRef = (id: string) =>
  `WHA-${String(id).slice(-6).toUpperCase()}`;

export function fmtTime(iso: string) {
  return new Date(iso)
    .toLocaleTimeString("en-AU", {
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    })
    .replace(" ", "")
    .toLowerCase();
}

export function fmtDuration(mins: number) {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h > 0 ? (m > 0 ? `${h}h ${m}min` : `${h}h`) : `${m}min`;
}

/** "Mon 7 Dec · 10:30am" */
export function fmtWhen(iso: string) {
  const d = new Date(iso);
  const day = d.toLocaleDateString("en-AU", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
  return `${day.replace(",", "")} · ${fmtTime(iso)}`;
}

export function fmtMoney(amount: number | null | undefined, currency = "AUD") {
  if (amount == null || Number.isNaN(amount)) return null;
  if (amount === 0) return "Free";
  const prefix = currency.toUpperCase() === "AUD" ? "A$" : `${currency.toUpperCase()} `;
  return `${prefix}${amount.toFixed(2)}`;
}

// ─── Tickets (GET /api/tickets) ─────────────────────────────────────────────
// Three shapes come back: EventTicketPurchase (paid tickets, has items),
// EventRedemption (free registration, one uniqueKey) and deal Redemption
// (vouchers, has deal). See components/Dashboard/Ticket/ticket-utils.ts.

export function ticketCount(item: any): number {
  if (item?.items?.length) {
    return item.items.reduce(
      (n: number, li: any) => n + (li.uniqueKeys?.length ?? li.quantity ?? 0),
      0,
    );
  }
  if (item?.uniqueKeys?.length) return item.uniqueKeys.length;
  return item?.uniqueKey ? 1 : 0;
}

/** The last moment the ticket is good for (end of the event's last day, or the deal's end). */
export function ticketEndsAt(item: any): Date | null {
  if (item?.event) {
    const last = getEventLocalDate(item.event.dateRange?.to || item.event.dateRange?.from);
    if (!last) return null;
    return new Date(last.getFullYear(), last.getMonth(), last.getDate() + 1);
  }
  if (item?.deal?.valid_till) return new Date(item.deal.valid_till);
  return null;
}

/** Sort key: when the event starts, or when the voucher ends. */
export function ticketStartsAt(item: any): Date | null {
  if (item?.event) {
    const first = getEventLocalDate(item.event.dateRange?.from);
    if (!first) return null;
    const [h, m] = String(item.event.startTime ?? "")
      .split(":")
      .map(Number);
    if (!Number.isNaN(h)) first.setHours(h, Number.isNaN(m) ? 0 : m);
    return first;
  }
  if (item?.deal?.valid_till) return new Date(item.deal.valid_till);
  return null;
}

/** "Sun 20 Dec · 7:30pm", or "Valid till 31 Dec" for a voucher. */
export function ticketWhen(item: any): string {
  if (item?.event) {
    const first = getEventLocalDate(item.event.dateRange?.from);
    if (!first) return "Date to be announced";
    const day = first
      .toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short" })
      .replace(",", "");
    const time = formatEventDisplayTime(item.event.startTime);
    return time ? `${day} · ${time}` : day;
  }
  if (item?.deal?.valid_till) {
    return `Valid till ${new Date(item.deal.valid_till).toLocaleDateString("en-AU", {
      day: "numeric",
      month: "short",
      year: "numeric",
    })}`;
  }
  return "";
}
