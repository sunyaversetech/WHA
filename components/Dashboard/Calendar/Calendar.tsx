"use client";

import { useState, useMemo, useRef, useEffect } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Plus,
  Minus,
  ChevronDown,
  X,
  Clock,
  Package,
  Users,
  CalendarDays,
  User,
  Loader2,
  Ban,
  CalendarCheck,
  CalendarSync,
  Search,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Skeleton } from "@/components/ui/skeleton";
import { useGetEmployees } from "@/services/employee.service";
import { useGetServices } from "@/services/services.service";
import { useGetCalendarBookings } from "@/services/calendar.service";
import Link from "next/link";
import ConnectCalendar from "@/components/Calendar/ConnectCalendar";
import { useBizId } from "@/components/Dashboard/v2026/api";

// ─── Constants ────────────────────────────────────────────────────────────────

const HOUR_H = 72; // px per hour
const GUTTER_W = 64; // time-label gutter width
const COL_MIN_W = 168; // minimum column width before horizontal scroll

// Calm palette for the grid (WHA dashboard tokens).
const INK = "#051e3a";
const LINE = "#E3E9F2"; // hour lines, borders
const LINE_SOFT = "#F0F3F8"; // half-hour lines
const CLOSED_TINT = "rgba(5, 30, 58, 0.04)"; // outside working hours
const NOW = "#E5484D"; // current-time line

const HOURS = Array.from({ length: 24 }, (_, i) => i);
const DAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const RESOURCE_PALETTE = [
  "#051e3a",
  "#0ea5e9",
  "#10b981",
  "#f59e0b",
  "#ef4444",
  "#8b5cf6",
  "#ec4899",
  "#14b8a6",
  "#f97316",
  "#84cc16",
];

type CalendarView = "day" | "week" | "month";
type CalendarMode = "employee" | "resource";

// ─── Helpers ──────────────────────────────────────────────────────────────────

function getMonday(d: Date): Date {
  const date = new Date(d);
  const day = date.getDay();
  date.setDate(date.getDate() - (day === 0 ? 6 : day - 1));
  date.setHours(0, 0, 0, 0);
  return date;
}

function addDays(d: Date, n: number): Date {
  const r = new Date(d);
  r.setDate(r.getDate() + n);
  return r;
}

function sameDay(a: Date, b: Date) {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

function isToday(d: Date) {
  return sameDay(d, new Date());
}

function fmtISO(d: Date) {
  // Use LOCAL date parts so the date string matches what the user sees,
  // not the UTC date (which differs by timezone offset).
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function fmtTime(d: Date) {
  const h = d.getHours();
  const m = d.getMinutes();
  const ap = h >= 12 ? "PM" : "AM";
  const hr = h === 0 ? 12 : h > 12 ? h - 12 : h;
  return `${hr}:${m.toString().padStart(2, "0")} ${ap}`;
}

function fmtHourLabel(h: number) {
  if (h === 0) return "12 AM";
  if (h < 12) return `${h} AM`;
  if (h === 12) return "12 PM";
  return `${h - 12} PM`;
}

function getInitials(name = "") {
  return name
    .split(" ")
    .map((w) => w[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);
}

function resourceColor(id: string) {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0;
  return RESOURCE_PALETTE[Math.abs(h) % RESOURCE_PALETTE.length];
}

function eventColor(booking: any, mode: CalendarMode) {
  if (mode === "employee")
    return booking.employee_id?.calendar_color || "#4DD0E1";
  const svcId = booking.service_id?._id || booking.service_id || "";
  return resourceColor(svcId);
}

function minutesFromMidnight(date: Date) {
  return date.getHours() * 60 + date.getMinutes();
}

function isDark(hex: string) {
  try {
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    return 0.299 * r + 0.587 * g + 0.114 * b < 128;
  } catch {
    return true;
  }
}

// ─── Availability Helpers ─────────────────────────────────────────────────────

const DAY_NAMES = [
  "sunday",
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
];

/** Returns true if the employee's shift covers [timeStr, timeStr+durationMins] on dateStr. */
function empCanTakeSlot(
  employee: any,
  dateStr: string, // "YYYY-MM-DD"
  timeStr: string, // "HH:MM" (local, 24h)
  durationMins: number,
): boolean {
  if (!dateStr || !timeStr) return true; // not enough info yet — don't restrict
  const dayName = DAY_NAMES[new Date(dateStr + "T12:00:00").getDay()];
  const daySched = (employee.availability_schedule ?? []).find(
    (s: any) => (s.day_of_week ?? "").toLowerCase() === dayName,
  );
  if (!daySched?.is_working || !daySched.shifts?.length) return false;

  const [h, m] = timeStr.split(":").map(Number);
  const startMins = h * 60 + m;
  const endMins = startMins + durationMins;

  return daySched.shifts.some((shift: any) => {
    if (!shift.start || !shift.end) return false;
    const [sh, sm] = (shift.start as string).split(":").map(Number);
    const [eh, em] = (shift.end as string).split(":").map(Number);
    return startMins >= sh * 60 + sm && endMins <= eh * 60 + em;
  });
}

/** Returns true if the employee provides the service (service_overrides check). */
function empCanDoService(employee: any, serviceId: string): boolean {
  if (!employee.service_overrides?.length) return true; // no restrictions
  return employee.service_overrides.some((o: any) => {
    const id =
      typeof o.service_id === "string"
        ? o.service_id
        : (o.service_id?._id ?? o.service_id)?.toString();
    return id === serviceId;
  });
}

// ─── Column Avatar ────────────────────────────────────────────────────────────

function ColumnAvatar({
  name,
  photo,
  color,
  size = 36,
}: {
  name: string;
  photo?: string;
  color?: string;
  size?: number;
}) {
  const bg = color || "#1e3a5f";
  return (
    <div
      className="flex shrink-0 items-center justify-center overflow-hidden rounded-full"
      style={{ width: size, height: size, background: photo ? undefined : bg }}>
      {photo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={photo} alt="" className="h-full w-full object-cover" />
      ) : (
        <span
          className="font-bold"
          style={{ color: isDark(bg) ? "#ffffff" : INK, fontSize: Math.round(size * 0.36) }}>
          {getInitials(name)}
        </span>
      )}
    </div>
  );
}

// ─── Blocked Time Block ───────────────────────────────────────────────────────

function BlockedTimeBlock({
  entry,
  onDelete,
}: {
  entry: any;
  onDelete: (entry: any) => void;
}) {
  const start = new Date(entry.start_time);
  const end = new Date(entry.end_time);
  const top = (minutesFromMidnight(start) / 60) * HOUR_H;
  const mins = (end.getTime() - start.getTime()) / 60_000;
  const height = Math.max((mins / 60) * HOUR_H, 24);

  return (
    <button
      onClick={() => onDelete(entry)}
      title={`Blocked ${fmtTime(start)} – ${fmtTime(end)}. Click to remove.`}
      style={{ position: "absolute", top: top + 1, left: 3, right: 3, height: height - 2, zIndex: 6 }}
      className="flex items-start gap-1.5 overflow-hidden rounded-lg border border-dashed border-[#B8C2D3] bg-[#EEF1F6] px-2 py-1 text-left text-[#5b6b82] transition-colors hover:bg-[#E4E9F1] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-wha-blue">
      <Ban size={12} className="mt-0.5 shrink-0" aria-hidden="true" />
      <span className="min-w-0 truncate text-xs font-semibold leading-4">
        {entry.description || "Blocked"}
        {height >= 40 ? (
          <span className="block truncate font-normal">
            {fmtTime(start)} – {fmtTime(end)}
          </span>
        ) : null}
      </span>
    </button>
  );
}

// ─── Overlap layout ───────────────────────────────────────────────────────────

function computeOverlapLayout(
  bookings: any[],
): Map<string, { colIndex: number; totalCols: number }> {
  const sorted = [...bookings].sort(
    (a, b) =>
      new Date(a.start_time).getTime() - new Date(b.start_time).getTime(),
  );
  const layout = new Map<string, { colIndex: number; totalCols: number }>();

  // Assign a column index to each booking (greedy, like Google Calendar)
  for (const booking of sorted) {
    const start = new Date(booking.start_time).getTime();
    const end = new Date(booking.end_time).getTime();
    const overlapping = sorted.filter((b) => {
      const bs = new Date(b.start_time).getTime();
      const be = new Date(b.end_time).getTime();
      return bs < end && be > start;
    });
    const usedCols = new Set(
      overlapping
        .filter((b) => b._id !== booking._id && layout.has(b._id))
        .map((b) => layout.get(b._id)!.colIndex),
    );
    let colIndex = 0;
    while (usedCols.has(colIndex)) colIndex++;
    layout.set(booking._id, { colIndex, totalCols: 1 });
  }

  // Second pass: set totalCols = max colIndex+1 across each overlap group
  for (const booking of sorted) {
    const start = new Date(booking.start_time).getTime();
    const end = new Date(booking.end_time).getTime();
    const overlapping = sorted.filter((b) => {
      const bs = new Date(b.start_time).getTime();
      const be = new Date(b.end_time).getTime();
      return bs < end && be > start;
    });
    const totalCols =
      Math.max(...overlapping.map((b) => layout.get(b._id)?.colIndex ?? 0)) + 1;
    for (const b of overlapping) {
      const info = layout.get(b._id);
      if (info) layout.set(b._id, { ...info, totalCols });
    }
  }

  return layout;
}

// ─── Event Block ──────────────────────────────────────────────────────────────

/** "Sita Sharma" for a member, the typed-in name for a walk-in. */
function customerOf(booking: any): string {
  return (booking.user_id as any)?.name || booking.client?.name || booking.customer_name || "Guest";
}

// Bookings are a soft tint of the team member's colour with a solid bar on the
// left: the colour still says who, the dark text stays easy to read.
function EventBlock({
  booking,
  mode,
  onClick,
  colIndex = 0,
  totalCols = 1,
}: {
  booking: any;
  mode: CalendarMode;
  onClick: () => void;
  colIndex?: number;
  totalCols?: number;
}) {
  const start = new Date(booking.start_time);
  const end = new Date(booking.end_time);
  const top = (minutesFromMidnight(start) / 60) * HOUR_H;
  const height = Math.max(((booking.duration || 30) / 60) * HOUR_H, 24);
  const color = eventColor(booking, mode);
  const customerName = customerOf(booking);
  const serviceName = booking.service_id?.name || "Service";
  const qty = booking.inventory_quantity;
  const pending = booking.status === "pending";
  const done = booking.status === "completed";
  const oneLine = height < 44;
  // Side by side with other bookings: first name only, and less of the time.
  const shared = totalCols >= 2;
  const shownName = shared ? customerName.split(" ")[0] : customerName;

  const pct = 100 / totalCols;
  const leftPct = colIndex * pct;
  const rightPct = (totalCols - colIndex - 1) * pct;

  return (
    <button
      onClick={onClick}
      title={`${customerName} · ${serviceName} · ${fmtTime(start)} – ${fmtTime(end)}${pending ? " · Pending" : ""}`}
      style={{
        position: "absolute",
        top: top + 1,
        left: `calc(${leftPct}% + 3px)`,
        right: `calc(${rightPct}% + 3px)`,
        height: height - 2,
        background: pending ? "#ffffff" : `color-mix(in srgb, ${color} 14%, white)`,
        borderLeft: `3px solid ${color}`,
        outlineColor: color,
        zIndex: 5,
      }}
      className={cn(
        "flex flex-col items-stretch justify-start overflow-hidden rounded-lg px-2 py-1 text-left text-wha-navy transition-shadow hover:shadow-[0_2px_10px_rgba(5,30,58,0.16)] focus-visible:outline-2 focus-visible:outline-offset-1",
        pending && "outline-1 outline-dashed -outline-offset-1",
        done && "opacity-70",
      )}>
      {oneLine ? (
        <p className="truncate text-xs font-semibold leading-4">
          {shared ? "" : <span className="font-normal text-wha-ink-2">{fmtTime(start)} </span>}
          {shownName}
          {qty && qty > 1 ? ` ×${qty}` : ""}
        </p>
      ) : (
        <>
          <p className="truncate text-[13px] font-semibold leading-[18px]">
            {shownName}
            {qty && qty > 1 ? <span className="ml-1 font-normal text-wha-ink-2">×{qty}</span> : null}
          </p>
          <p className="truncate text-xs leading-4 text-wha-ink-2">
            {shared ? fmtTime(start).replace(":00", "") : `${fmtTime(start)} – ${fmtTime(end)}`}
          </p>
          {height >= 62 && <p className="truncate text-xs leading-4 text-wha-ink-2">{serviceName}</p>}
          {pending && height >= 80 && (
            <span className="mt-1 inline-block rounded-full bg-[#FFF4E0] px-1.5 text-[11px] font-semibold leading-4 text-[#7A4A00]">
              Pending
            </span>
          )}
        </>
      )}
    </button>
  );
}

// ─── Booking Detail Panel ─────────────────────────────────────────────────────

const STATUS_STYLES: Record<string, { badge: string; label: string }> = {
  pending: {
    badge: "bg-[#FFF4E0] text-[#7A4A00] border border-[#F5D9A0]",
    label: "Pending",
  },
  confirmed: {
    badge: "bg-wha-ice text-wha-blue-dark border border-wha-line-2",
    label: "Confirmed",
  },
  rescheduled: {
    badge: "bg-[#F1EAFE] text-[#5B2DB0] border border-[#DCCBFA]",
    label: "Rescheduled",
  },
  arrived: {
    badge: "bg-[#E0F5F3] text-[#0B5E57] border border-[#B5E3DE]",
    label: "Arrived",
  },
  completed: {
    badge: "bg-[#E7F6EE] text-[#145C34] border border-[#BFE5CF]",
    label: "Completed",
  },
  cancelled: {
    badge: "bg-[#FDECEC] text-[#8A1C1C] border border-[#F5C6C6]",
    label: "Cancelled",
  },
  no_show: {
    badge: "bg-[#EEF1F6] text-[#3d4b60] border border-[#D5DCE8]",
    label: "No Show",
  },
  refunded: {
    badge: "bg-[#FFEEDD] text-[#8A4200] border border-[#F7D2A8]",
    label: "Refunded",
  },
};

function getStatusTransitions(status: string, bookingDate: Date): string[] {
  const today = new Date();
  const isToday =
    bookingDate.getFullYear() === today.getFullYear() &&
    bookingDate.getMonth() === today.getMonth() &&
    bookingDate.getDate() === today.getDate();
  const isPast = !isToday && bookingDate < today;

  switch (status) {
    case "pending":
      return ["confirmed", "rescheduled", "cancelled"];
    case "confirmed":
      if (isToday) return ["arrived", "completed", "rescheduled", "cancelled"];
      if (isPast) return ["no_show", "cancelled"];
      return ["rescheduled", "cancelled"];
    case "rescheduled":
      return ["confirmed", "cancelled"];
    case "arrived":
      if (isToday) return ["completed", "cancelled"];
      if (isPast) return ["completed", "no_show", "cancelled"];
      return [];
    default:
      return [];
  }
}

function BookingDetailPanel({
  booking: initialBooking,
  mode,
  allEmployees,
  onClose,
  onRefresh,
}: {
  booking: any;
  mode: CalendarMode;
  allEmployees: any[];
  onClose: () => void;
  onRefresh: () => void;
}) {
  const [booking, setBooking] = useState(initialBooking);
  const [statusLoading, setStatusLoading] = useState<string | null>(null);
  const [reassignLoading, setReassignLoading] = useState(false);
  const [showReassign, setShowReassign] = useState(false);
  const [showReschedule, setShowReschedule] = useState(false);
  const [rescheduleLoading, setRescheduleLoading] = useState(false);
  const [selectedEmpId, setSelectedEmpId] = useState(
    booking.employee_id?._id || booking.employee_id || "",
  );
  const [actionError, setActionError] = useState("");

  // Reschedule form state — pre-filled with current booking time
  const _start = new Date(booking.start_time);
  const pad = (n: number) => String(n).padStart(2, "0");
  const [rescheduleForm, setRescheduleForm] = useState({
    date: fmtISO(_start),
    time: `${pad(_start.getHours())}:${pad(_start.getMinutes())}`,
  });

  const handleReschedule = async () => {
    setRescheduleLoading(true);
    setActionError("");
    try {
      const [h, m] = rescheduleForm.time.split(":").map(Number);
      const newStart = new Date(rescheduleForm.date);
      newStart.setHours(h, m, 0, 0);
      const res = await fetch(`/api/bookings/${booking._id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          start_time: newStart.toISOString(),
          duration: booking.duration,
          status: "rescheduled",
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to reschedule");
      setBooking((b: any) => ({
        ...b,
        start_time: data.data?.start_time ?? newStart.toISOString(),
        end_time: data.data?.end_time,
        status: "rescheduled",
      }));
      setShowReschedule(false);
      onRefresh();
    } catch (e: any) {
      setActionError(e.message);
    } finally {
      setRescheduleLoading(false);
    }
  };

  const color = eventColor(booking, mode);
  const start = new Date(booking.start_time);
  const end = new Date(booking.end_time);
  const customer = booking.user_id as any;
  const employee = booking.employee_id;
  const service = booking.service_id;
  const isEmployeeBased =
    !service?.service_type || service.service_type === "employee_based";

  const nextStatuses = getStatusTransitions(booking.status, start);

  const pad2 = (n: number) => String(n).padStart(2, "0");
  const bookingDateStr = fmtISO(start);
  const bookingTimeStr = `${pad2(start.getHours())}:${pad2(start.getMinutes())}`;
  const bookingDuration =
    booking.duration || Math.round((end.getTime() - start.getTime()) / 60_000);
  const serviceId = service?._id || booking.service_id;

  const eligibleEmployees = allEmployees.filter(
    (emp) =>
      empCanTakeSlot(emp, bookingDateStr, bookingTimeStr, bookingDuration) &&
      empCanDoService(emp, serviceId),
  );

  const handleStatusChange = async (newStatus: string) => {
    setStatusLoading(newStatus);
    setActionError("");
    try {
      const res = await fetch("/api/bookings/status", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bookingId: booking._id, newStatus }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update status");
      setBooking((b: any) => ({ ...b, status: newStatus }));
      onRefresh();
    } catch (e: any) {
      setActionError(e.message);
    } finally {
      setStatusLoading(null);
    }
  };

  const handleReassign = async () => {
    setReassignLoading(true);
    setActionError("");
    try {
      const res = await fetch(`/api/bookings/${booking._id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ employee_id: selectedEmpId || null }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to reassign");
      setBooking((b: any) => ({ ...b, employee_id: data.data?.employee_id }));
      setShowReassign(false);
      onRefresh();
    } catch (e: any) {
      setActionError(e.message);
    } finally {
      setReassignLoading(false);
    }
  };

  const statusInfo = STATUS_STYLES[booking.status] ?? STATUS_STYLES.pending;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:justify-end bg-black/40 p-0 sm:p-4"
      onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="bg-white border border-gray-200 rounded-t-2xl sm:rounded-2xl w-full sm:w-84 shadow-2xl overflow-hidden">
        <div className="h-1.5 w-full" style={{ background: color }} />
        <div className="p-4">
          {/* Header */}
          <div className="flex items-start justify-between mb-4">
            <div>
              <h3 className="text-base font-bold text-gray-900">
                {service?.name || "Booking"}
              </h3>
              <p className="text-xs text-gray-400 mt-0.5">
                {start.toLocaleDateString("en-US", {
                  weekday: "long",
                  month: "long",
                  day: "numeric",
                })}
              </p>
            </div>
            <button
              onClick={onClose}
              className="text-gray-400 hover:text-gray-900 p-1">
              <X size={16} />
            </button>
          </div>

          {/* Details */}
          <div className="space-y-2.5">
            <div className="flex items-center gap-2.5">
              <Clock size={13} className="text-gray-400 shrink-0" />
              <p className="text-sm text-gray-900">
                {fmtTime(start)} – {fmtTime(end)}
                <span className="text-gray-400 ml-1.5">
                  · {booking.duration} min
                </span>
              </p>
            </div>
            {customer && (
              <div className="flex items-center gap-2.5">
                <User size={13} className="text-gray-400 shrink-0" />
                <div>
                  <p className="text-sm text-gray-900">
                    {customer.name || "Walk-in"}
                  </p>
                  {customer.email && (
                    <p className="text-xs text-gray-400">{customer.email}</p>
                  )}
                </div>
              </div>
            )}
            {employee && (
              <div className="flex items-center gap-2.5">
                <Users size={13} className="text-gray-400 shrink-0" />
                <p className="text-sm text-gray-900">
                  {employee.full_name}
                  {isEmployeeBased && (
                    <button
                      onClick={() => setShowReassign((v) => !v)}
                      className="ml-2 text-[11px] text-[#051e3a] hover:underline">
                      Reassign
                    </button>
                  )}
                </p>
              </div>
            )}
            {service && (
              <div className="flex items-center gap-2.5">
                <Package size={13} className="text-gray-400 shrink-0" />
                <p className="text-sm text-gray-900">
                  {service.name}
                  {booking.total_price != null && (
                    <span className="text-gray-400 ml-1.5">
                      · ${booking.total_price}
                    </span>
                  )}
                </p>
              </div>
            )}

            {/* Status badge */}
            <div className="flex items-center gap-2">
              <span
                className={cn(
                  "text-[11px] font-semibold px-2 py-0.5 rounded-full",
                  statusInfo.badge,
                )}>
                {statusInfo.label}
              </span>
              <span
                className={cn(
                  "text-[11px] font-semibold px-2 py-0.5 rounded-full",
                  booking.payment_status === "paid"
                    ? "bg-[#E7F6EE] text-[#145C34]"
                    : "bg-[#FFF4E0] text-[#7A4A00]",
                )}>
                {booking.payment_status}
              </span>
            </div>

            {booking.notes && (
              <p className="text-xs text-gray-400 bg-gray-100 rounded-lg p-2.5 leading-relaxed">
                {booking.notes}
              </p>
            )}
          </div>

          {/* Reassign employee inline */}
          {showReassign && isEmployeeBased && (
            <div className="mt-4 pt-4 border-t border-gray-200 space-y-2.5">
              <p className="text-[11px] font-bold text-gray-400 uppercase tracking-wider">
                Reassign Employee
              </p>
              <select
                value={selectedEmpId}
                onChange={(e) => setSelectedEmpId(e.target.value)}
                className="w-full bg-gray-50 border border-gray-200 text-gray-900 text-sm rounded-lg px-3 py-2 focus:outline-none focus:border-[#051e3a]">
                <option value="">Unassigned</option>
                {eligibleEmployees.length > 0 ? (
                  eligibleEmployees.map((emp) => (
                    <option key={emp._id} value={emp._id}>
                      {emp.full_name}
                    </option>
                  ))
                ) : (
                  <option disabled value="">
                    No available employees
                  </option>
                )}
              </select>
              {eligibleEmployees.length === 0 && (
                <p className="text-[10px] text-amber-400 mt-1">
                  No employees are available at this booking&apos;s time and
                  duration.
                </p>
              )}
              <div className="flex gap-2">
                <button
                  onClick={() => setShowReassign(false)}
                  className="flex-1 py-1.5 text-xs font-semibold text-gray-400 border border-gray-200 rounded-lg hover:bg-gray-50">
                  Cancel
                </button>
                <button
                  onClick={handleReassign}
                  disabled={reassignLoading}
                  className="flex-1 py-1.5 text-xs font-bold bg-[#051e3a] text-white rounded-lg hover:bg-[#082040] disabled:opacity-50 flex items-center justify-center gap-1">
                  {reassignLoading && (
                    <Loader2 size={11} className="animate-spin" />
                  )}
                  Save
                </button>
              </div>
            </div>
          )}

          {/* Reschedule form */}
          {showReschedule && (
            <div className="mt-4 pt-4 border-t border-gray-200 space-y-2.5">
              <p className="text-[11px] font-bold text-gray-400 uppercase tracking-wider">
                Reschedule Appointment
              </p>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[10px] text-gray-500 block mb-1">
                    New Date
                  </label>
                  <input
                    type="date"
                    value={rescheduleForm.date}
                    onChange={(e) =>
                      setRescheduleForm((f) => ({ ...f, date: e.target.value }))
                    }
                    className="w-full bg-gray-50 border border-gray-200 text-gray-900 text-xs rounded-lg px-3 py-2 focus:outline-none focus:border-[#051e3a]"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-gray-500 block mb-1">
                    New Time
                  </label>
                  <input
                    type="time"
                    value={rescheduleForm.time}
                    onChange={(e) =>
                      setRescheduleForm((f) => ({ ...f, time: e.target.value }))
                    }
                    className="w-full bg-gray-50 border border-gray-200 text-gray-900 text-xs rounded-lg px-3 py-2 focus:outline-none focus:border-[#051e3a]"
                  />
                </div>
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => setShowReschedule(false)}
                  className="flex-1 py-1.5 text-xs font-semibold text-gray-400 border border-gray-200 rounded-lg hover:bg-gray-50">
                  Cancel
                </button>
                <button
                  onClick={handleReschedule}
                  disabled={rescheduleLoading}
                  className="flex-1 py-1.5 text-xs font-bold bg-purple-600 text-gray-900 rounded-lg hover:bg-purple-700 disabled:opacity-50 flex items-center justify-center gap-1">
                  {rescheduleLoading && (
                    <Loader2 size={11} className="animate-spin" />
                  )}
                  Confirm
                </button>
              </div>
            </div>
          )}

          {/* Status change actions */}
          {!showReschedule && nextStatuses.length > 0 && (
            <div className="mt-4 pt-4 border-t border-gray-200">
              <p className="text-[11px] font-bold text-gray-400 uppercase tracking-wider mb-2.5">
                Update Status
              </p>
              <div className="flex flex-wrap gap-2">
                {nextStatuses.map((st) => {
                  const info = STATUS_STYLES[st];
                  const actionColors: Record<string, string> = {
                    confirmed: "bg-[#051e3a] hover:bg-[#082040] text-white",
                    rescheduled: "bg-purple-600 hover:bg-purple-700 text-white",
                    arrived: "bg-teal-600 hover:bg-teal-700 text-white",
                    completed: "bg-emerald-600 hover:bg-emerald-700 text-white",
                    no_show: "bg-gray-500 hover:bg-gray-600 text-white",
                    cancelled: "bg-red-600 hover:bg-red-700 text-white",
                  };
                  return (
                    <button
                      key={st}
                      disabled={!!statusLoading}
                      onClick={() => {
                        if (st === "rescheduled") {
                          setShowReschedule(true);
                        } else {
                          handleStatusChange(st);
                        }
                      }}
                      className={cn(
                        "flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors disabled:opacity-50",
                        actionColors[st] ||
                          "bg-gray-700 hover:bg-gray-600 text-gray-900",
                      )}>
                      {statusLoading === st && (
                        <Loader2 size={11} className="animate-spin" />
                      )}
                      {info?.label ?? st}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {actionError && (
            <p className="mt-3 text-xs text-red-400 bg-red-500/10 px-3 py-2 rounded-lg">
              {actionError}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

function CurrentTimeIndicator({ inset = 0 }: { inset?: number }) {
  const [now, setNow] = useState(new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(id);
  }, []);

  const top = (minutesFromMidnight(now) / 60) * HOUR_H;

  return (
    <div
      aria-hidden="true"
      style={{ position: "absolute", top: top - 4, left: inset, right: 0, zIndex: 10 }}
      className="pointer-events-none flex items-center">
      <span className="-ml-1 h-2 w-2 shrink-0 rounded-full" style={{ background: NOW }} />
      <span className="h-[2px] flex-1" style={{ background: NOW }} />
    </div>
  );
}

// ─── Team / resource chips: the colour key and the filter in one ──────────────

function FilterChips({
  employees,
  services,
  mode,
  selectedId,
  onSelect,
}: {
  employees: any[];
  services: any[];
  mode: CalendarMode;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
}) {
  const items = mode === "employee" ? employees : services;
  const chip = (active: boolean) =>
    cn(
      "flex h-9 shrink-0 items-center gap-2 rounded-full border px-3 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-wha-blue",
      active ? "border-wha-navy bg-wha-navy text-white" : "border-wha-line bg-white text-wha-navy hover:border-wha-line-2 hover:bg-wha-ice-2",
    );
  return (
    <div
      role="group"
      aria-label={mode === "employee" ? "Show bookings for" : "Show resource"}
      className="flex min-w-0 items-center gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      <button type="button" aria-pressed={selectedId === null} onClick={() => onSelect(null)} className={chip(selectedId === null)}>
        {mode === "employee" ? "Everyone" : "All resources"}
      </button>
      {items.map((item) => {
        const active = selectedId === item._id;
        const color = mode === "employee" ? item.calendar_color || "#4DD0E1" : resourceColor(item._id);
        return (
          <button
            key={item._id}
            type="button"
            aria-pressed={active}
            onClick={() => onSelect(active ? null : item._id)}
            className={chip(active)}>
            <span aria-hidden="true" className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: color }} />
            <span className="max-w-[140px] truncate">{(item.full_name || item.name || "").split(" ")[0] || "—"}</span>
          </button>
        );
      })}
    </div>
  );
}

// ─── Time Gutter (shared) ─────────────────────────────────────────────────────

// Labels are centred on their hour line.
function TimeGutter() {
  return (
    <div
      className="shrink-0 bg-white"
      style={{ position: "sticky", left: 0, zIndex: 15, width: GUTTER_W, borderRight: `1px solid ${LINE}` }}>
      {HOURS.map((h) => (
        <div key={h} className="absolute left-0 right-0 flex items-center justify-end pr-2.5" style={{ top: h * HOUR_H }}>
          {h > 0 && (
            <span className="-translate-y-1/2 whitespace-nowrap text-xs leading-none text-wha-muted [font-variant-numeric:tabular-nums]">
              {fmtHourLabel(h)}
            </span>
          )}
        </div>
      ))}
    </div>
  );
}

// ─── Hour / Half-hour Grid Lines ──────────────────────────────────────────────

function GridLines() {
  return (
    <>
      {HOURS.map((h) => (
        <div key={`hr-${h}`} className="absolute left-0 right-0" style={{ top: h * HOUR_H, borderTop: `1px solid ${LINE}` }} />
      ))}
      {HOURS.map((h) => (
        <div
          key={`hh-${h}`}
          className="absolute left-0 right-0"
          style={{ top: h * HOUR_H + HOUR_H / 2, borderTop: `1px solid ${LINE_SOFT}` }}
        />
      ))}
    </>
  );
}

// ─── No-schedule Empty State ─────────────────────────────────────────────────

function NoScheduleState() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-4 px-6 py-16 text-center">
      <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-wha-ice">
        <CalendarDays size={30} className="text-wha-blue-dark" aria-hidden="true" />
      </div>
      <div>
        <h3 className="m-0 font-display text-lg font-bold text-wha-navy">Nobody is rostered on this day</h3>
        <p className="m-0 mt-1 max-w-sm text-sm leading-5 text-wha-muted">
          Add working hours for your team and their columns will show here, ready for bookings.
        </p>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-2.5">
        <Link
          href="/dashboard/employees?tab=schedule"
          className="flex h-10 items-center rounded-full bg-wha-navy px-4 text-sm font-semibold text-white hover:bg-wha-navy-2">
          Set working hours
        </Link>
        <Link
          href="/dashboard/employees"
          className="flex h-10 items-center rounded-full border-[1.5px] border-wha-line bg-white px-4 text-sm font-semibold text-wha-navy hover:bg-wha-ice-2">
          View team
        </Link>
      </div>
    </div>
  );
}

// ─── Unavailability Overlay ───────────────────────────────────────────────────

function getUnavailableZones(
  employee: any,
  dateStr: string,
): { topPx: number; heightPx: number }[] {
  const dayName = DAY_NAMES[new Date(dateStr + "T12:00:00").getDay()];
  const daySched = (employee.availability_schedule ?? []).find(
    (s: any) => (s.day_of_week ?? "").toLowerCase() === dayName,
  );
  const toPx = (mins: number) => (mins / 60) * HOUR_H;

  if (!daySched?.is_working || !daySched.shifts?.length) {
    return [{ topPx: 0, heightPx: 24 * HOUR_H }];
  }

  const shifts = daySched.shifts
    .filter((s: any) => s.start && s.end)
    .map((s: any) => {
      const [sh, sm] = (s.start as string).split(":").map(Number);
      const [eh, em] = (s.end as string).split(":").map(Number);
      return { start: sh * 60 + sm, end: eh * 60 + em };
    })
    .sort((a: any, b: any) => a.start - b.start);

  const zones: { topPx: number; heightPx: number }[] = [];
  if (shifts[0].start > 0)
    zones.push({ topPx: 0, heightPx: toPx(shifts[0].start) });
  for (let i = 0; i < shifts.length - 1; i++) {
    if (shifts[i].end < shifts[i + 1].start)
      zones.push({
        topPx: toPx(shifts[i].end),
        heightPx: toPx(shifts[i + 1].start - shifts[i].end),
      });
  }
  const last = shifts[shifts.length - 1];
  if (last.end < 24 * 60)
    zones.push({ topPx: toPx(last.end), heightPx: toPx(24 * 60 - last.end) });
  return zones;
}

/** Returns the shift label for the header badge, e.g. "9:00 AM – 5:00 PM" or null if not working */
function getShiftLabel(employee: any, dateStr: string): string | null {
  const dayName = DAY_NAMES[new Date(dateStr + "T12:00:00").getDay()];
  const daySched = (employee.availability_schedule ?? []).find(
    (s: any) => (s.day_of_week ?? "").toLowerCase() === dayName,
  );
  if (!daySched?.is_working || !daySched.shifts?.length) return null;
  const fmt = (t: string) => {
    const [h, m] = t.split(":").map(Number);
    const ap = h >= 12 ? "PM" : "AM";
    const hr = h === 0 ? 12 : h > 12 ? h - 12 : h;
    return `${hr}:${m.toString().padStart(2, "0")} ${ap}`;
  };
  const s = daySched.shifts[0];
  return `${fmt(s.start)} – ${fmt(s.end)}`;
}

/** Unavailable zones for resource_based (availability_schedule) and group_session (group_schedule) columns */
function getResourceUnavailableZones(
  service: any,
  dateStr: string,
): { topPx: number; heightPx: number }[] {
  const dayName = DAY_NAMES[new Date(dateStr + "T12:00:00").getDay()];
  const toPx = (mins: number) => (mins / 60) * HOUR_H;
  const toMins = (t: string) => {
    const [h, m] = t.split(":").map(Number);
    return h * 60 + m;
  };

  if (service.service_type === "resource_based") {
    const sched = (service.availability_schedule ?? []).find(
      (s: any) => (s.day_of_week ?? "").toLowerCase() === dayName,
    );
    if (!sched?.is_available) return [{ topPx: 0, heightPx: 24 * HOUR_H }];
    const startMins = toMins(sched.start_time || "09:00");
    const endMins = toMins(sched.end_time || "17:00");
    const zones: { topPx: number; heightPx: number }[] = [];
    if (startMins > 0) zones.push({ topPx: 0, heightPx: toPx(startMins) });
    if (endMins < 24 * 60)
      zones.push({ topPx: toPx(endMins), heightPx: toPx(24 * 60 - endMins) });
    return zones;
  }

  if (service.service_type === "group_session") {
    const groupDay = (service.group_schedule ?? []).find(
      (s: any) => (s.day_of_week ?? "").toLowerCase() === dayName,
    );
    if (!groupDay?.is_active || !groupDay.slots?.length)
      return [{ topPx: 0, heightPx: 24 * HOUR_H }];
    const slots = [...groupDay.slots]
      .map((s: any) => ({
        start: toMins(s.start_time),
        end: toMins(s.end_time),
      }))
      .sort((a, b) => a.start - b.start);
    const zones: { topPx: number; heightPx: number }[] = [];
    let prev = 0;
    for (const slot of slots) {
      if (slot.start > prev)
        zones.push({ topPx: toPx(prev), heightPx: toPx(slot.start - prev) });
      prev = slot.end;
    }
    if (prev < 24 * 60)
      zones.push({ topPx: toPx(prev), heightPx: toPx(24 * 60 - prev) });
    return zones;
  }

  return [];
}

/** Header label for resource/group columns, e.g. "9:00 AM – 5:00 PM" or null if unavailable */
function getServiceLabel(service: any, dateStr: string): string | null {
  const dayName = DAY_NAMES[new Date(dateStr + "T12:00:00").getDay()];
  const fmt = (t: string) => {
    const [h, m] = t.split(":").map(Number);
    const ap = h >= 12 ? "PM" : "AM";
    const hr = h === 0 ? 12 : h > 12 ? h - 12 : h;
    return `${hr}:${m.toString().padStart(2, "0")} ${ap}`;
  };

  if (service.service_type === "resource_based") {
    const sched = (service.availability_schedule ?? []).find(
      (s: any) => (s.day_of_week ?? "").toLowerCase() === dayName,
    );
    if (!sched?.is_available) return null;
    return `${fmt(sched.start_time)} – ${fmt(sched.end_time)}`;
  }

  if (service.service_type === "group_session") {
    const groupDay = (service.group_schedule ?? []).find(
      (s: any) => (s.day_of_week ?? "").toLowerCase() === dayName,
    );
    if (!groupDay?.is_active || !groupDay.slots?.length) return null;
    return groupDay.slots
      .map((s: any) => `${fmt(s.start_time)}–${fmt(s.end_time)}`)
      .join(", ");
  }

  return null;
}

function UnavailableZone({
  topPx,
  heightPx,
}: {
  topPx: number;
  heightPx: number;
}) {
  // Outside working hours: a flat, quiet tint the hour lines still show through.
  return (
    <div
      aria-hidden="true"
      className="absolute left-0 right-0 cursor-default"
      style={{ top: topPx, height: heightPx, zIndex: 4, backgroundColor: CLOSED_TINT }}
      onClick={(e) => e.stopPropagation()}
    />
  );
}

// ─── Employee Column (DayView per-employee column with hover indicator) ────────

function EmployeeColumn({
  col,
  date,
  bookings,
  blockedTimes,
  mode,
  onBookingClick,
  onBlockedTimeClick,
  onSlotClick,
}: {
  col: any;
  date: Date;
  bookings: any[];
  blockedTimes: any[];
  mode: CalendarMode;
  onBookingClick: (b: any) => void;
  onBlockedTimeClick: (entry: any) => void;
  onSlotClick?: (slot: SlotClick) => void;
}) {
  const [hoverY, setHoverY] = useState<number | null>(null);

  const unavailableZones =
    mode === "employee"
      ? getUnavailableZones(col, fmtISO(date))
      : getResourceUnavailableZones(col, fmtISO(date));

  const snap = (y: number) => Math.round(Math.max(0, Math.floor((y / HOUR_H) * 60)) / 15) * 15;
  const yToLabel = (y: number) => {
    const t = new Date(date);
    t.setHours(Math.floor(snap(y) / 60) % 24, snap(y) % 60, 0, 0);
    return fmtTime(t);
  };
  const layout = computeOverlapLayout(bookings);

  return (
    <div
      className="relative flex-1 cursor-pointer last:border-r-0"
      style={{ minWidth: COL_MIN_W, borderRight: `1px solid ${LINE}` }}
      onMouseMove={(e) => {
        const rect = e.currentTarget.getBoundingClientRect();
        setHoverY(e.clientY - rect.top);
      }}
      onMouseLeave={() => setHoverY(null)}
      onClick={(e) => {
        if (!onSlotClick) return;
        if ((e.target as Element).closest("button")) return;
        const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
        const snapped = snap(e.clientY - rect.top);
        const t = new Date(date);
        t.setHours(Math.floor(snapped / 60), snapped % 60, 0, 0);
        onSlotClick({ time: t, date, column: col, x: e.clientX, y: e.clientY });
      }}>
      <GridLines />

      {bookings.map((b) => {
        const { colIndex = 0, totalCols = 1 } = layout.get(b._id) ?? {};
        return (
          <EventBlock
            key={b._id}
            booking={b}
            mode={mode}
            onClick={() => onBookingClick(b)}
            colIndex={colIndex}
            totalCols={totalCols}
          />
        );
      })}

      {mode === "employee" &&
        blockedTimes.map((bt) => <BlockedTimeBlock key={bt._id} entry={bt} onDelete={onBlockedTimeClick} />)}

      {unavailableZones.map((zone, i) => (
        <UnavailableZone key={i} topPx={zone.topPx} heightPx={zone.heightPx} />
      ))}

      {/* Where a click would land, to the nearest 15 minutes */}
      {hoverY !== null && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-0 right-0 flex items-center"
          style={{ top: (snap(hoverY) / 60) * HOUR_H - 10, zIndex: 3 }}>
          <span className="ml-1 whitespace-nowrap rounded-md bg-wha-ice px-1.5 text-[11px] font-semibold leading-5 text-wha-blue-dark">
            {yToLabel(hoverY)}
          </span>
          <span className="h-px flex-1 bg-wha-line-2" />
        </div>
      )}
    </div>
  );
}

// ─── Day View ─────────────────────────────────────────────────────────────────

function DayView({
  date,
  columns,
  bookings,
  blockedTimes,
  mode,
  onBookingClick,
  onBlockedTimeClick,
  onSlotClick,
}: {
  date: Date;
  columns: any[];
  bookings: any[];
  blockedTimes: any[];
  mode: CalendarMode;
  onBookingClick: (b: any) => void;
  onBlockedTimeClick: (entry: any) => void;
  onSlotClick?: (slot: SlotClick) => void;
}) {
  const todayFlag = isToday(date);
  const gridH = 24 * HOUR_H;

  const bookingsByColumn = useMemo(() => {
    const map: Record<string, any[]> = {};
    columns.forEach((col) => {
      map[col._id] = [];
    });
    bookings.forEach((b) => {
      const colId =
        mode === "employee"
          ? b.employee_id?._id || b.employee_id
          : b.service_id?._id || b.service_id;
      if (colId && map[colId] !== undefined) map[colId].push(b);
    });
    return map;
  }, [bookings, columns, mode]);

  const blockedByColumn = useMemo(() => {
    const map: Record<string, any[]> = {};
    columns.forEach((col) => {
      map[col._id] = [];
    });
    blockedTimes.forEach((bt) => {
      const empId =
        bt.employee_id?._id ||
        bt.employee_id?.toString?.() ||
        String(bt.employee_id);
      if (map[empId] !== undefined) map[empId].push(bt);
    });
    return map;
  }, [blockedTimes, columns]);

  if (columns.length === 0) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-4 px-6 py-16 text-center">
        <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-wha-ice">
          {mode === "employee" ? (
            <Users size={30} className="text-wha-blue-dark" aria-hidden="true" />
          ) : (
            <Package size={30} className="text-wha-blue-dark" aria-hidden="true" />
          )}
        </div>
        <div>
          <h3 className="m-0 font-display text-lg font-bold text-wha-navy">
            {mode === "employee" ? "No team members yet" : "No resources yet"}
          </h3>
          <p className="m-0 mt-1 max-w-sm text-sm leading-5 text-wha-muted">
            {mode === "employee"
              ? "Add the people who take bookings and each gets a column here."
              : "Services booked by room, court or class show here once you add one."}
          </p>
        </div>
        <Link
          href={mode === "employee" ? "/dashboard/employees" : "/dashboard/services"}
          className="flex h-10 items-center rounded-full bg-wha-navy px-4 text-sm font-semibold text-white hover:bg-wha-navy-2">
          {mode === "employee" ? "Add team member" : "Add a service"}
        </Link>
      </div>
    );
  }

  const allNotWorking =
    mode === "employee" &&
    bookings.length === 0 &&
    columns.every((col) => getShiftLabel(col, fmtISO(date)) === null);

  if (allNotWorking) return <NoScheduleState />;

  return (
    <div className="w-max min-w-full">
      {/* Column headers stay put while the grid scrolls */}
      <div className="sticky top-0 flex bg-white" style={{ zIndex: 20, borderBottom: `1px solid ${LINE}` }}>
        <div className="sticky left-0 shrink-0 bg-white" style={{ zIndex: 21, width: GUTTER_W, borderRight: `1px solid ${LINE}` }} />
        {columns.map((col) => {
          const label =
            mode === "employee"
              ? getShiftLabel(col, fmtISO(date))
              : getServiceLabel(col, fmtISO(date));
          const count = (bookingsByColumn[col._id] || []).length;
          return (
            <div
              key={col._id}
              className="flex flex-1 items-center gap-2.5 px-3 py-2.5 last:border-r-0"
              style={{ minWidth: COL_MIN_W, borderRight: `1px solid ${LINE}` }}>
              <ColumnAvatar
                name={col.full_name || col.name}
                photo={col.employee_photo}
                color={mode === "employee" ? col.calendar_color : resourceColor(col._id)}
              />
              <div className="min-w-0 flex-1">
                <p className="m-0 truncate text-sm font-semibold leading-5 text-wha-navy">{col.full_name || col.name}</p>
                <p className={cn("m-0 truncate text-xs leading-4", label ? "text-wha-muted" : "text-[#8A94A6]")}>
                  {label ?? (mode === "employee" ? "Not working" : "Not available")}
                </p>
              </div>
              {count > 0 && (
                <span
                  title={`${count} booking${count === 1 ? "" : "s"}`}
                  className="shrink-0 rounded-full bg-wha-ice px-2 text-xs font-semibold leading-5 text-wha-blue-dark">
                  {count}
                </span>
              )}
            </div>
          );
        })}
      </div>

      <div className="relative flex" style={{ height: gridH }}>
        <TimeGutter />
        {columns.map((col) => (
          <EmployeeColumn
            key={col._id}
            col={col}
            date={date}
            bookings={bookingsByColumn[col._id] || []}
            blockedTimes={blockedByColumn[col._id] || []}
            mode={mode}
            onBookingClick={onBookingClick}
            onBlockedTimeClick={onBlockedTimeClick}
            onSlotClick={onSlotClick}
          />
        ))}
        {todayFlag && <CurrentTimeIndicator inset={GUTTER_W} />}
      </div>
    </div>
  );
}

// ─── Week View ────────────────────────────────────────────────────────────────

function WeekView({
  weekDays,
  bookings,
  blockedTimes,
  mode,
  onBookingClick,
  onBlockedTimeClick,
  onSlotClick,
  onDayClick,
}: {
  weekDays: Date[];
  bookings: any[];
  blockedTimes: any[];
  mode: CalendarMode;
  onBookingClick: (b: any) => void;
  onBlockedTimeClick: (entry: any) => void;
  onSlotClick?: (slot: SlotClick) => void;
  onDayClick: (d: Date) => void;
}) {
  const gridH = 24 * HOUR_H;

  const bookingsByDay = useMemo(() => {
    const map: Record<string, any[]> = {};
    weekDays.forEach((d) => {
      map[fmtISO(d)] = [];
    });
    bookings.forEach((b) => {
      const k = fmtISO(new Date(b.start_time));
      if (map[k]) map[k].push(b);
    });
    return map;
  }, [bookings, weekDays]);

  const blockedByDay = useMemo(() => {
    const map: Record<string, any[]> = {};
    weekDays.forEach((d) => {
      map[fmtISO(d)] = [];
    });
    blockedTimes.forEach((bt) => {
      const k = fmtISO(new Date(bt.start_time));
      if (map[k]) map[k].push(bt);
    });
    return map;
  }, [blockedTimes, weekDays]);

  return (
    <div className="w-max min-w-full">
      <div className="sticky top-0 flex bg-white" style={{ zIndex: 20, borderBottom: `1px solid ${LINE}` }}>
        <div className="sticky left-0 shrink-0 bg-white" style={{ zIndex: 21, width: GUTTER_W, borderRight: `1px solid ${LINE}` }} />
        {weekDays.map((day, i) => {
          const todayFlag = isToday(day);
          const count = (bookingsByDay[fmtISO(day)] || []).length;
          return (
            <button
              key={i}
              type="button"
              onClick={() => onDayClick(day)}
              aria-label={`Open ${day.toLocaleDateString("en-AU", { weekday: "long", day: "numeric", month: "long" })}, ${count} booking${count === 1 ? "" : "s"}`}
              className="flex min-w-[112px] flex-1 items-center justify-center gap-2 py-2.5 transition-colors last:border-r-0 hover:bg-wha-ice-2 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-wha-blue"
              style={{ borderRight: `1px solid ${LINE}` }}>
              <span className={cn("text-sm font-semibold", todayFlag ? "text-wha-blue-dark" : "text-wha-muted")}>
                {DAY_SHORT[day.getDay()]}
              </span>
              <span
                className={cn(
                  "flex h-8 min-w-8 items-center justify-center rounded-full px-1 font-display text-base font-bold",
                  todayFlag ? "bg-wha-blue text-white" : "text-wha-navy",
                )}>
                {day.getDate()}
              </span>
              {count > 0 && <span className="text-xs font-semibold text-wha-muted">· {count}</span>}
            </button>
          );
        })}
      </div>

      <div className="relative flex" style={{ height: gridH }}>
        <TimeGutter />
        {weekDays.map((day, di) => {
          const key = fmtISO(day);
          const todayFlag = isToday(day);
          const dayBookings = bookingsByDay[key] || [];
          const layout = computeOverlapLayout(dayBookings);
          return (
            <div
              key={di}
              className={cn("relative min-w-[112px] flex-1 cursor-pointer last:border-r-0", todayFlag && "bg-[#F7FAFF]")}
              style={{ borderRight: `1px solid ${LINE}` }}
              onClick={(e) => {
                if (!onSlotClick) return;
                if ((e.target as Element).closest("button")) return;
                const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
                const y = e.clientY - rect.top;
                const totalMin = Math.floor((y / HOUR_H) * 60);
                const snapped = Math.round(totalMin / 15) * 15;
                const t = new Date(day);
                t.setHours(Math.floor(snapped / 60), snapped % 60, 0, 0);
                onSlotClick({ time: t, date: day, x: e.clientX, y: e.clientY });
              }}>
              <GridLines />
              {dayBookings.map((b) => {
                const { colIndex = 0, totalCols = 1 } = layout.get(b._id) ?? {};
                return (
                  <EventBlock
                    key={b._id}
                    booking={b}
                    mode={mode}
                    onClick={() => onBookingClick(b)}
                    colIndex={colIndex}
                    totalCols={totalCols}
                  />
                );
              })}
              {mode === "employee" &&
                (blockedByDay[key] || []).map((bt) => (
                  <BlockedTimeBlock key={bt._id} entry={bt} onDelete={onBlockedTimeClick} />
                ))}
              {todayFlag && <CurrentTimeIndicator />}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ─── Month View ───────────────────────────────────────────────────────────────

const MONTH_CHIPS = 3; // bookings named in a day before "+N more"

function MonthView({
  days,
  month,
  selected,
  bookings,
  mode,
  onDayClick,
  onBookingClick,
}: {
  days: Date[];
  month: number;
  selected: Date;
  bookings: any[];
  mode: CalendarMode;
  onDayClick: (d: Date) => void;
  onBookingClick: (b: any) => void;
}) {
  const byDay = useMemo(() => {
    const map: Record<string, any[]> = {};
    bookings.forEach((b) => {
      const k = fmtISO(new Date(b.start_time));
      (map[k] ??= []).push(b);
    });
    Object.values(map).forEach((list) =>
      list.sort((a, b) => new Date(a.start_time).getTime() - new Date(b.start_time).getTime()),
    );
    return map;
  }, [bookings]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="grid grid-cols-7" style={{ borderBottom: `1px solid ${LINE}` }}>
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
          <div key={d} className="px-2 py-2 text-center text-xs font-semibold text-wha-muted sm:text-left sm:px-3">
            {d}
          </div>
        ))}
      </div>
      <div className="grid flex-1 grid-cols-7" style={{ gridAutoRows: "minmax(0, 1fr)" }}>
        {days.map((day) => {
          const key = fmtISO(day);
          const list = byDay[key] || [];
          const inMonth = day.getMonth() === month;
          const todayFlag = isToday(day);
          const isSelected = sameDay(day, selected);
          return (
            <div
              key={key}
              className={cn("relative flex min-h-[64px] flex-col gap-1 p-1.5 sm:min-h-[112px] sm:p-2", !inMonth && "bg-[#FAFBFD]")}
              style={{ borderRight: `1px solid ${LINE}`, borderBottom: `1px solid ${LINE}` }}>
              <button
                type="button"
                onClick={() => onDayClick(day)}
                aria-label={`${day.toLocaleDateString("en-AU", { weekday: "long", day: "numeric", month: "long" })}, ${list.length} booking${list.length === 1 ? "" : "s"}`}
                aria-current={todayFlag ? "date" : undefined}
                className="flex items-center justify-center gap-1.5 rounded-lg after:absolute after:inset-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-wha-blue sm:justify-start">
                <span
                  className={cn(
                    "flex h-7 min-w-7 items-center justify-center rounded-full px-1 text-sm font-semibold",
                    todayFlag
                      ? "bg-wha-blue text-white"
                      : isSelected
                        ? "bg-wha-ice text-wha-blue-dark sm:bg-transparent sm:text-wha-navy"
                        : inMonth
                          ? "text-wha-navy"
                          : "text-[#8A94A6]",
                  )}>
                  {day.getDate()}
                </span>
                {list.length > 0 && (
                  <span className="hidden text-xs font-semibold text-wha-muted sm:inline">
                    {list.length} booking{list.length === 1 ? "" : "s"}
                  </span>
                )}
              </button>

              {/* Phones: a dot per booking, up to four */}
              {list.length > 0 && (
                <div aria-hidden="true" className="flex items-center justify-center gap-0.5 sm:hidden">
                  {list.slice(0, 4).map((b) => (
                    <span key={b._id} className="h-1.5 w-1.5 rounded-full" style={{ background: eventColor(b, mode) }} />
                  ))}
                </div>
              )}

              <div className="hidden min-h-0 flex-col gap-1 sm:flex">
                {list.slice(0, MONTH_CHIPS).map((b) => (
                  <button
                    key={b._id}
                    type="button"
                    onClick={() => onBookingClick(b)}
                    title={`${customerOf(b)} · ${b.service_id?.name || "Service"} · ${fmtTime(new Date(b.start_time))}`}
                    className="relative z-[1] flex items-center gap-1.5 rounded-md px-1.5 py-0.5 text-left text-xs leading-4 text-wha-navy hover:bg-wha-ice-2 focus-visible:outline-2 focus-visible:outline-wha-blue">
                    <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full" style={{ background: eventColor(b, mode) }} />
                    <span className="shrink-0 text-wha-muted [font-variant-numeric:tabular-nums]">
                      {fmtTime(new Date(b.start_time)).replace(":00", "").replace(" ", "").toLowerCase()}
                    </span>
                    <span className="truncate font-semibold">{customerOf(b)}</span>
                  </button>
                ))}
                {list.length > MONTH_CHIPS && (
                  <span className="px-1.5 text-xs font-semibold text-wha-blue-dark">+{list.length - MONTH_CHIPS} more</span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ─── Agenda (phones): the day as a plain list ─────────────────────────────────

function AgendaList({
  date,
  bookings,
  blockedTimes,
  mode,
  loading,
  onBookingClick,
  onBlockedTimeClick,
  onAdd,
}: {
  date: Date;
  bookings: any[];
  blockedTimes: any[];
  mode: CalendarMode;
  loading: boolean;
  onBookingClick: (b: any) => void;
  onBlockedTimeClick: (entry: any) => void;
  onAdd: () => void;
}) {
  const rows = useMemo(
    () =>
      [
        ...bookings.map((b) => ({ kind: "booking" as const, at: new Date(b.start_time).getTime(), item: b })),
        ...(mode === "employee" ? blockedTimes : []).map((bt) => ({
          kind: "blocked" as const,
          at: new Date(bt.start_time).getTime(),
          item: bt,
        })),
      ].sort((a, b) => a.at - b.at),
    [bookings, blockedTimes, mode],
  );

  if (loading && rows.length === 0) {
    return (
      <div className="flex flex-col gap-2.5 p-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-[76px] w-full rounded-2xl" />
        ))}
      </div>
    );
  }

  if (rows.length === 0) {
    return (
      <div className="flex flex-col items-center gap-3 px-6 py-14 text-center">
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-wha-ice">
          <CalendarDays size={26} className="text-wha-blue-dark" aria-hidden="true" />
        </div>
        <p className="m-0 font-display text-base font-bold text-wha-navy">
          Nothing booked {isToday(date) ? "today" : `on ${date.toLocaleDateString("en-AU", { weekday: "long" })}`}
        </p>
        <button
          type="button"
          onClick={onAdd}
          className="flex h-10 items-center gap-1.5 rounded-full bg-wha-navy px-4 text-sm font-semibold text-white">
          <Plus size={16} aria-hidden="true" />
          Add appointment
        </button>
      </div>
    );
  }

  return (
    <ul className="m-0 flex list-none flex-col gap-2.5 p-4">
      {rows.map(({ kind, item }) => {
        const start = new Date(item.start_time);
        const end = new Date(item.end_time);
        if (kind === "blocked") {
          return (
            <li key={`bt-${item._id}`}>
              <button
                type="button"
                onClick={() => onBlockedTimeClick(item)}
                className="flex w-full items-center gap-3 rounded-2xl border border-dashed border-[#B8C2D3] bg-[#EEF1F6] px-3.5 py-3 text-left text-[#5b6b82]">
                <Ban size={16} className="shrink-0" aria-hidden="true" />
                <span className="min-w-0 flex-1 truncate text-sm font-semibold">{item.description || "Blocked"}</span>
                <span className="shrink-0 text-sm [font-variant-numeric:tabular-nums]">
                  {fmtTime(start)} – {fmtTime(end)}
                </span>
              </button>
            </li>
          );
        }
        const color = eventColor(item, mode);
        const who = item.employee_id?.full_name;
        return (
          <li key={item._id}>
            <button
              type="button"
              onClick={() => onBookingClick(item)}
              className="flex w-full items-stretch gap-3 rounded-2xl border border-wha-line bg-white py-3 pl-0 pr-3.5 text-left">
              <span aria-hidden="true" className="w-1 shrink-0 rounded-r-full" style={{ background: color }} />
              <span className="flex w-[68px] shrink-0 flex-col justify-center text-sm leading-5 [font-variant-numeric:tabular-nums]">
                <span className="font-semibold text-wha-navy">{fmtTime(start)}</span>
                <span className="text-wha-muted">{fmtTime(end)}</span>
              </span>
              <span className="flex min-w-0 flex-1 flex-col justify-center">
                <span className="truncate text-[15px] font-semibold leading-5 text-wha-navy">{customerOf(item)}</span>
                <span className="truncate text-sm leading-5 text-wha-muted">
                  {item.service_id?.name || "Service"}
                  {who ? ` · ${who.split(" ")[0]}` : ""}
                </span>
              </span>
              {item.status === "pending" && (
                <span className="self-center rounded-full bg-[#FFF4E0] px-2 text-xs font-semibold leading-6 text-[#7A4A00]">Pending</span>
              )}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

// ─── Slot types ───────────────────────────────────────────────────────────────

interface SlotClick {
  time: Date;
  date: Date;
  column?: any;
  x: number;
  y: number;
}

// ─── Add Dropdown ─────────────────────────────────────────────────────────────

function AddDropdown({
  onAddAppointment,
  onAddBlockedTime,
}: {
  onAddAppointment: () => void;
  onAddBlockedTime: () => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const h = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node))
        setOpen(false);
    };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, []);

  const item =
    "flex w-full items-center gap-3 px-4 py-3 text-left text-sm font-semibold text-wha-navy hover:bg-wha-ice-2 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-wha-blue";

  return (
    <div ref={ref} className="relative shrink-0">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex h-10 items-center gap-1.5 rounded-full bg-wha-navy px-4 text-sm font-semibold text-white hover:bg-wha-navy-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-wha-blue">
        <Plus size={16} aria-hidden="true" />
        Add
        <ChevronDown size={14} aria-hidden="true" />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-full z-50 mt-2 w-56 overflow-hidden rounded-2xl border border-wha-line bg-white py-1 shadow-[0_12px_32px_rgba(5,30,58,0.16)]">
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onAddAppointment();
              setOpen(false);
            }}
            className={item}>
            <CalendarCheck size={16} className="text-wha-blue-dark" aria-hidden="true" />
            Appointment
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onAddBlockedTime();
              setOpen(false);
            }}
            className={item}>
            <Ban size={16} className="text-wha-muted" aria-hidden="true" />
            Blocked time
          </button>
        </div>
      )}
    </div>
  );
}

// ─── Slot Context Menu ────────────────────────────────────────────────────────

function SlotContextMenu({
  slot,
  onAddAppointment,
  onAddBlockedTime,
  onClose,
}: {
  slot: SlotClick;
  onAddAppointment: () => void;
  onAddBlockedTime: () => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);

  // Clamp to viewport after render
  const [pos, setPos] = useState({ x: slot.x + 8, y: slot.y + 8 });
  useEffect(() => {
    if (!ref.current) return;
    const { width, height } = ref.current.getBoundingClientRect();
    setPos({
      x: Math.min(slot.x + 8, window.innerWidth - width - 8),
      y: Math.min(slot.y + 8, window.innerHeight - height - 8),
    });
  }, [slot.x, slot.y]);

  const who = slot.column?.full_name || slot.column?.name;
  const item =
    "flex w-full items-center gap-3 px-4 py-3 text-left text-sm font-semibold text-wha-navy hover:bg-wha-ice-2 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-wha-blue";

  return (
    <>
      <div className="fixed inset-0 z-40" onClick={onClose} />
      <div
        ref={ref}
        role="menu"
        className="fixed z-50 w-72 overflow-hidden rounded-2xl border border-wha-line bg-white shadow-[0_12px_32px_rgba(5,30,58,0.18)]"
        style={{ left: pos.x, top: pos.y }}>
        <div className="flex items-center justify-between gap-2 border-b border-wha-line px-4 py-3">
          <span className="min-w-0 truncate text-sm font-semibold text-wha-navy">
            {fmtTime(slot.time)}
            <span className="font-normal text-wha-muted">
              {" · "}
              {slot.date.toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short" })}
              {who ? ` · ${who.split(" ")[0]}` : ""}
            </span>
          </span>
          <button type="button" onClick={onClose} aria-label="Close" className="shrink-0 text-wha-muted hover:text-wha-navy">
            <X size={16} aria-hidden="true" />
          </button>
        </div>
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            onAddAppointment();
            onClose();
          }}
          className={item}>
          <CalendarCheck size={16} className="text-wha-blue-dark" aria-hidden="true" />
          Add appointment
        </button>
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            onAddBlockedTime();
            onClose();
          }}
          className={item}>
          <Ban size={16} className="text-wha-muted" aria-hidden="true" />
          Block this time
        </button>
      </div>
    </>
  );
}

// ─── Appointment Wizard Drawer ────────────────────────────────────────────────

// ─── Appointment Wizard ──────────────────────────────────────────────────────

type WizardStep = "service" | "employee" | "datetime" | "confirm";

function AppointmentWizard({
  employees,
  services,
  prefill,
  onClose,
  onSuccess,
}: {
  employees: any[];
  services: any[];
  prefill: SlotClick;
  onClose: () => void;
  onSuccess: () => void;
}) {
  const fromSlot = !!prefill.column;
  const initDate = fmtISO(prefill.date);

  const [stepIdx, setStepIdx] = useState(0);
  const [serviceSearch, setServiceSearch] = useState("");
  const [selectedService, setSelectedService] = useState<any>(null);
  const [selectedEmpId, setSelectedEmpId] = useState<string>(
    prefill.column?._id || "",
  );
  const [date, setDate] = useState(initDate);
  const [selectedSlot, setSelectedSlot] = useState<string>("");
  const [quantity, setQuantity] = useState(1);
  const [customerName, setCustomerName] = useState("");
  const [notes, setNotes] = useState("");
  const [slots, setSlots] = useState<string[]>([]);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [slotsError, setSlotsError] = useState("");
  const [slotFetchKey, setSlotFetchKey] = useState(0);
  const [submitLoading, setSubmitLoading] = useState(false);
  const [error, setError] = useState("");

  // Holds the latest fetch params; read by the effect so it never has a stale closure.
  const slotParamsRef = useRef({ date: initDate, serviceId: "", empId: "" });

  const isEmployeeBased =
    !selectedService?.service_type ||
    selectedService?.service_type === "employee_based";

  // Max quantity for the selected slot: group slot capacity or resource max_concurrent_bookings
  const maxQuantity = useMemo(() => {
    if (!selectedService || isEmployeeBased) return 1;
    if (selectedService.service_type === "group_session" && selectedSlot) {
      const slotDate = new Date(selectedSlot);
      const dayName = DAY_NAMES[slotDate.getDay()];
      const slotMins = slotDate.getHours() * 60 + slotDate.getMinutes();
      const groupDay = (selectedService.group_schedule ?? []).find(
        (d: any) => (d.day_of_week ?? "").toLowerCase() === dayName,
      );
      const match = (groupDay?.slots ?? []).find((s: any) => {
        const [h, m] = (s.start_time || "0:0").split(":").map(Number);
        return h * 60 + m === slotMins;
      });
      if (match?.capacity) return match.capacity as number;
    }
    return (selectedService.max_concurrent_bookings as number) || 20;
  }, [selectedService, isEmployeeBased, selectedSlot]);

  const stepSequence = useMemo((): WizardStep[] => {
    const s: WizardStep[] = ["service"];
    if (isEmployeeBased) s.push("employee");
    s.push("datetime");
    s.push("confirm");
    return s;
  }, [isEmployeeBased]);

  const currentStep = stepSequence[stepIdx];
  const totalSteps = stepSequence.length;

  // Called from event handlers (never inside an effect) to reset display state
  // and kick off a new slot fetch.
  const triggerSlotFetch = (d: string, serviceId: string, empId: string) => {
    slotParamsRef.current = { date: d, serviceId, empId };
    setSlotsLoading(true);
    setSlots([]);
    setSelectedSlot("");
    setSlotFetchKey((k) => k + 1);
  };

  // Only fires when slotFetchKey increments; reads fresh params from the ref.
  useEffect(() => {
    const { date: d, serviceId, empId } = slotParamsRef.current;
    if (!serviceId) return;
    let active = true;
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    // "for=staff": the business filling its own calendar, so the rules for
    // customers (notice, pauses, being live) don't hide times.
    const p = new URLSearchParams({
      date: d,
      service_id: serviceId,
      timezone: tz,
      for: "staff",
    });
    if (empId) p.set("employee_id", empId);
    setSlotsError("");
    fetch(`/api/bookings/available-slots?${p}`)
      .then((r) => r.json())
      .then((data) => {
        if (!active) return;
        if (data.success) setSlots(data.available_slots || []);
        else
          setSlotsError(
            data.code === "PAST_DATE"
              ? "That date has passed. Pick today or a later date."
              : data.message || data.error || "We couldn’t load the times for this date. Please try again.",
          );
      })
      .catch(() => {
        if (active) setSlotsError("We couldn’t load the times for this date. Check your connection and try again.");
      })
      .finally(() => {
        if (active) setSlotsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [slotFetchKey]);

  const goNext = () => {
    if (currentStep === "service" && !selectedService) {
      setError("Please select a service.");
      return;
    }
    if (currentStep === "datetime" && !selectedSlot) {
      setError("Please select an available time.");
      return;
    }
    setError("");
    const nextStep = stepSequence[stepIdx + 1];
    if (nextStep === "datetime" && selectedService) {
      triggerSlotFetch(date, selectedService._id, selectedEmpId);
    }
    setStepIdx((s) => Math.min(s + 1, totalSteps - 1));
  };

  const goBack = () => {
    setError("");
    setStepIdx((s) => Math.max(0, s - 1));
  };

  const handleSubmit = async () => {
    if (!selectedSlot) {
      setError("No time slot selected.");
      return;
    }
    setSubmitLoading(true);
    setError("");
    try {
      const res = await fetch("/api/calendar/appointments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          service_id: selectedService._id,
          employee_id: selectedEmpId || null,
          start_time: selectedSlot,
          duration: selectedService.base_duration || 60,
          quantity: isEmployeeBased ? 1 : quantity,
          customer_name: customerName || undefined,
          notes: notes || undefined,
          total_price:
            (selectedService.base_price ?? 0) *
            (isEmployeeBased ? 1 : quantity),
        }),
      });
      const data = await res.json();
      if (!res.ok)
        throw new Error(data.error || "Failed to create appointment");
      onSuccess();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSubmitLoading(false);
    }
  };

  const filteredServices = useMemo(() => {
    const q = serviceSearch.toLowerCase();
    return services.filter(
      (s) =>
        !q ||
        s.name?.toLowerCase().includes(q) ||
        s.category?.toLowerCase().includes(q),
    );
  }, [services, serviceSearch]);

  const groupedServices = useMemo(() => {
    const map: Record<string, any[]> = {};
    for (const svc of filteredServices) {
      const cat = svc.category || "Other";
      if (!map[cat]) map[cat] = [];
      map[cat].push(svc);
    }
    return map;
  }, [filteredServices]);

  const eligibleEmployees = useMemo(() => {
    if (!selectedService) return employees;
    return employees.filter((emp) => empCanDoService(emp, selectedService._id));
  }, [employees, selectedService]);

  const stepLabels: Record<WizardStep, string> = {
    service: "Service",
    employee: "Employee",
    datetime: "Date & Time",
    confirm: "Confirm",
  };

  const dateLabel = new Date(date + "T12:00:00").toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  });

  return (
    <>
      {/* Backdrop */}
      <div
        className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm"
        onClick={onClose}
      />

      {/* Centered wizard card */}
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 pointer-events-none">
        <div
          className="w-full max-w-xl bg-white border border-gray-200 rounded-2xl shadow-2xl flex flex-col pointer-events-auto"
          style={{ maxHeight: "92vh" }}
          onClick={(e) => e.stopPropagation()}>
          {/* Header */}
          <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200 shrink-0">
            <div className="flex items-center gap-2">
              <CalendarCheck size={15} className="text-[#051e3a]" />
              <h2 className="text-sm font-bold text-gray-900">
                New Appointment
              </h2>
            </div>
            <button
              onClick={onClose}
              className="text-gray-400 hover:text-gray-900 transition-colors p-1 rounded-lg hover:bg-white/5">
              <X size={17} />
            </button>
          </div>

          {/* Progress bar */}
          <div className="flex items-center px-6 py-3 border-b border-gray-200 shrink-0 gap-0">
            {stepSequence.map((step, i) => (
              <div
                key={step}
                className="flex items-center flex-1 last:flex-none">
                <div className="flex items-center gap-1.5">
                  <div
                    className={cn(
                      "w-5 h-5 rounded-full flex items-center justify-center text-[9px] font-bold shrink-0 transition-colors",
                      i < stepIdx
                        ? "bg-[#051e3a] text-white"
                        : i === stepIdx
                          ? "bg-[#051e3a] text-white ring-2 ring-[#051e3a]/30"
                          : "bg-gray-50 border border-gray-200 text-gray-600",
                    )}>
                    {i < stepIdx ? "✓" : i + 1}
                  </div>
                  <span
                    className={cn(
                      "text-[10px] font-medium hidden sm:block whitespace-nowrap",
                      i === stepIdx
                        ? "text-gray-900"
                        : i < stepIdx
                          ? "text-[#051e3a]"
                          : "text-gray-600",
                    )}>
                    {stepLabels[step]}
                  </span>
                </div>
                {i < stepSequence.length - 1 && (
                  <div
                    className={cn(
                      "flex-1 h-px mx-2",
                      i < stepIdx ? "bg-[#051e3a]/50" : "bg-gray-100",
                    )}
                  />
                )}
              </div>
            ))}
          </div>

          {/* Step content */}
          <div className="flex-1 overflow-y-auto">
            {/* ── Step: Service ─────────────────────────────────────────── */}
            {currentStep === "service" && (
              <div className="p-5">
                <p className="text-[10px] font-bold text-gray-500 uppercase tracking-wider mb-3">
                  Select a Service
                </p>
                <div className="relative mb-4">
                  <Search
                    size={12}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500"
                  />
                  <input
                    value={serviceSearch}
                    onChange={(e) => setServiceSearch(e.target.value)}
                    placeholder="Search services…"
                    className="w-full bg-gray-50 border border-gray-200 text-gray-900 text-sm rounded-lg pl-8 pr-3 py-2 focus:outline-none focus:border-[#051e3a] placeholder:text-gray-600"
                  />
                </div>
                {Object.keys(groupedServices).length === 0 ? (
                  <p className="text-sm text-gray-500 text-center py-8">
                    No services found
                  </p>
                ) : (
                  <div className="space-y-4">
                    {Object.entries(groupedServices).map(([cat, svcs]) => (
                      <div key={cat}>
                        <p className="text-[10px] font-bold text-gray-500 uppercase tracking-wider mb-2">
                          {cat}
                        </p>
                        <div className="space-y-1.5">
                          {svcs.map((svc) => {
                            const sel = selectedService?._id === svc._id;
                            return (
                              <button
                                key={svc._id}
                                onClick={() => {
                                  setSelectedService(svc);
                                  setSelectedEmpId(prefill.column?._id || "");
                                  setSelectedSlot("");
                                  setQuantity(1);
                                }}
                                className={cn(
                                  "w-full text-left px-4 py-3 rounded-xl border transition-all flex items-center justify-between",
                                  sel
                                    ? "bg-[#051e3a]/15 border-[#051e3a]/60 text-gray-900"
                                    : "bg-gray-50 border-gray-200 text-gray-600 hover:border-[#051e3a]/40",
                                )}>
                                <div>
                                  <p className="text-sm font-semibold">
                                    {svc.name}
                                  </p>
                                  <p className="text-[11px] text-gray-500 mt-0.5 flex items-center gap-1.5">
                                    <span>
                                      {svc.duration_type === "not_fixed"
                                        ? "Flexible (full day)"
                                        : `${svc.base_duration} min`}
                                    </span>
                                    {svc.service_type && (
                                      <span className="px-1.5 py-0.5 rounded bg-gray-100 text-[9px] text-gray-400">
                                        {svc.service_type.replace(/_/g, " ")}
                                      </span>
                                    )}
                                  </p>
                                </div>
                                {svc.base_price != null && (
                                  <span
                                    className={cn(
                                      "text-sm font-bold shrink-0",
                                      sel ? "text-[#a093f8]" : "text-gray-400",
                                    )}>
                                    ${svc.base_price}
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* ── Step: Employee ────────────────────────────────────────── */}
            {currentStep === "employee" && (
              <div className="p-5">
                <p className="text-[10px] font-bold text-gray-500 uppercase tracking-wider mb-3">
                  Select an Employee
                </p>
                <div className="space-y-2">
                  <button
                    onClick={() => setSelectedEmpId("")}
                    className={cn(
                      "w-full text-left px-4 py-3 rounded-xl border transition-all",
                      !selectedEmpId
                        ? "bg-[#051e3a]/15 border-[#051e3a]/60 text-gray-900"
                        : "bg-gray-50 border-gray-200 text-gray-600 hover:border-[#051e3a]/40",
                    )}>
                    <p className="text-sm font-semibold">Any available</p>
                    <p className="text-[11px] text-gray-500">
                      Auto-assign to the first available employee
                    </p>
                  </button>
                  {eligibleEmployees.map((emp) => {
                    const sel = selectedEmpId === emp._id;
                    const shiftLabel = getShiftLabel(emp, date);
                    return (
                      <button
                        key={emp._id}
                        onClick={() => setSelectedEmpId(emp._id)}
                        className={cn(
                          "w-full text-left px-4 py-3 rounded-xl border transition-all flex items-center gap-3",
                          sel
                            ? "bg-[#051e3a]/15 border-[#051e3a]/60 text-gray-900"
                            : "bg-gray-50 border-gray-200 text-gray-600 hover:border-[#051e3a]/40",
                        )}>
                        <div
                          className="w-9 h-9 rounded-full flex items-center justify-center shrink-0 text-xs font-bold"
                          style={{
                            background: emp.calendar_color || "#1e3a5f",
                            color: "#fff",
                          }}>
                          {getInitials(emp.full_name)}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-semibold truncate">
                            {emp.full_name}
                          </p>
                          <p className="text-[11px] mt-0.5">
                            {shiftLabel ? (
                              <span className="text-emerald-400">
                                {shiftLabel}
                              </span>
                            ) : (
                              <span className="text-red-400">
                                Not working this day
                              </span>
                            )}
                          </p>
                        </div>
                        {sel && (
                          <div className="w-2 h-2 rounded-full bg-[#051e3a] shrink-0" />
                        )}
                      </button>
                    );
                  })}
                  {eligibleEmployees.length === 0 && (
                    <p className="text-sm text-gray-500 text-center py-6">
                      No employees can perform this service
                    </p>
                  )}
                </div>
              </div>
            )}

            {/* ── Step: Date & Time ─────────────────────────────────────── */}
            {currentStep === "datetime" && (
              <div className="p-5 space-y-5">
                {fromSlot ? (
                  <div className="flex items-center gap-2 text-xs text-gray-600 bg-gray-50 rounded-lg px-3 py-2.5 border border-gray-200">
                    <CalendarDays
                      size={13}
                      className="text-[#051e3a] shrink-0"
                    />
                    <span>{dateLabel}</span>
                  </div>
                ) : (
                  <div>
                    <p className="text-[10px] font-bold text-gray-500 uppercase tracking-wider mb-2">
                      Date
                    </p>
                    <input
                      type="date"
                      value={date}
                      onChange={(e) => {
                        setDate(e.target.value);
                        if (selectedService) {
                          triggerSlotFetch(
                            e.target.value,
                            selectedService._id,
                            selectedEmpId,
                          );
                        }
                      }}
                      className="bg-gray-50 border border-gray-200 text-gray-900 text-sm rounded-lg px-3 py-2 focus:outline-none focus:border-[#051e3a] w-full"
                    />
                  </div>
                )}

                <div>
                  <p className="text-[10px] font-bold text-gray-500 uppercase tracking-wider mb-3">
                    Available Times
                  </p>
                  {slotsLoading ? (
                    <div className="flex items-center gap-2 text-gray-500 text-sm py-4">
                      <Loader2 size={14} className="animate-spin" />
                      <span>Fetching available times…</span>
                    </div>
                  ) : slotsError ? (
                    <p role="alert" className="rounded-xl bg-[#FDECEC] px-3 py-2.5 text-sm font-semibold text-[#8A1C1C]">
                      {slotsError}
                    </p>
                  ) : slots.length === 0 ? (
                    <p className="text-sm text-gray-500 py-4">
                      No free times on this date. The team member may not be
                      rostered on, or the day is fully booked. Try another day
                      or team member.
                    </p>
                  ) : (
                    <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                      {slots.map((slot) => {
                        const sel = selectedSlot === slot;
                        return (
                          <button
                            key={slot}
                            onClick={() => setSelectedSlot(slot)}
                            className={cn(
                              "py-2 px-3 rounded-lg text-xs font-semibold border transition-all",
                              sel
                                ? "bg-[#051e3a] border-[#051e3a] text-white"
                                : "bg-gray-50 border-gray-200 text-gray-600 hover:border-[#051e3a]/50 hover:bg-gray-50",
                            )}>
                            {fmtTime(new Date(slot))}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* ── Step: Confirm ─────────────────────────────────────────── */}
            {currentStep === "confirm" && (
              <div className="p-5 space-y-4">
                {/* Booking summary */}
                <div className="bg-gray-50 border border-gray-200 rounded-xl p-4 space-y-3">
                  <p className="text-[10px] font-bold text-gray-500 uppercase tracking-wider">
                    Booking Summary
                  </p>
                  <div className="space-y-2 text-sm">
                    <div className="flex items-center gap-2">
                      <Package size={13} className="text-[#051e3a] shrink-0" />
                      <span className="text-gray-900 font-semibold">
                        {selectedService?.name}
                      </span>
                      <span className="text-gray-500 text-xs">
                        ·{" "}
                        {selectedService?.duration_type === "not_fixed"
                          ? "Flexible (full day)"
                          : `${selectedService?.base_duration} min`}
                      </span>
                      {selectedService?.base_price != null && (
                        <span className="text-gray-500 text-xs">
                          · ${selectedService.base_price}
                        </span>
                      )}
                    </div>
                    {selectedEmpId && (
                      <div className="flex items-center gap-2">
                        <User size={13} className="text-[#051e3a] shrink-0" />
                        <span className="text-gray-600">
                          {employees.find((e) => e._id === selectedEmpId)
                            ?.full_name ?? "—"}
                        </span>
                      </div>
                    )}
                    {selectedSlot && (
                      <div className="flex items-center gap-2">
                        <Clock size={13} className="text-[#051e3a] shrink-0" />
                        <span className="text-gray-600">
                          {dateLabel} · {fmtTime(new Date(selectedSlot))}
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Quantity — resource_based and group_session only */}
                {!isEmployeeBased && (
                  <div>
                    <p className="text-[10px] font-bold text-gray-500 uppercase tracking-wider mb-2">
                      Quantity
                      <span className="ml-1.5 font-normal text-gray-600 normal-case tracking-normal">
                        (max {maxQuantity})
                      </span>
                    </p>
                    <div className="flex items-center gap-3">
                      <button
                        onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                        disabled={quantity <= 1}
                        className="w-8 h-8 rounded-lg border border-gray-200 flex items-center justify-center text-gray-400 hover:text-gray-900 hover:bg-gray-50 disabled:opacity-40 transition-colors">
                        <Minus size={13} />
                      </button>
                      <span className="text-gray-900 font-bold text-lg w-8 text-center">
                        {quantity}
                      </span>
                      <button
                        onClick={() =>
                          setQuantity((q) => Math.min(maxQuantity, q + 1))
                        }
                        disabled={quantity >= maxQuantity}
                        className="w-8 h-8 rounded-lg border border-gray-200 flex items-center justify-center text-gray-400 hover:text-gray-900 hover:bg-gray-50 disabled:opacity-40 transition-colors">
                        <Plus size={13} />
                      </button>
                      {selectedService?.base_price != null && quantity > 1 && (
                        <span className="text-xs text-gray-500 ml-1">
                          = $
                          {(selectedService.base_price * quantity).toFixed(2)}
                        </span>
                      )}
                    </div>
                  </div>
                )}

                {/* Client */}
                <div>
                  <p className="text-[10px] font-bold text-gray-500 uppercase tracking-wider mb-2">
                    Client (optional)
                  </p>
                  <input
                    type="text"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Walk-in / name…"
                    className="w-full bg-gray-50 border border-gray-200 text-gray-900 text-sm rounded-lg px-3 py-2 focus:outline-none focus:border-[#051e3a] placeholder:text-gray-600"
                  />
                </div>

                {/* Notes */}
                <div>
                  <p className="text-[10px] font-bold text-gray-500 uppercase tracking-wider mb-2">
                    Notes (optional)
                  </p>
                  <textarea
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    rows={3}
                    placeholder="Optional notes…"
                    className="w-full bg-gray-50 border border-gray-200 text-gray-900 text-sm rounded-lg px-3 py-2 focus:outline-none focus:border-[#051e3a] placeholder:text-gray-600 resize-none"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Footer */}
          <div className="shrink-0 px-5 py-4 border-t border-gray-200 space-y-3">
            {error && (
              <p className="text-xs text-red-400 bg-red-500/10 px-3 py-2 rounded-lg">
                {error}
              </p>
            )}
            <div className="flex items-center gap-3">
              {stepIdx > 0 && (
                <button
                  onClick={goBack}
                  className="px-4 py-2.5 text-sm font-semibold text-gray-400 border border-gray-200 rounded-xl hover:bg-gray-50 transition-colors">
                  Back
                </button>
              )}
              <div className="flex-1" />
              {currentStep !== "confirm" ? (
                <button
                  onClick={goNext}
                  disabled={currentStep === "service" && !selectedService}
                  className="px-6 py-2.5 text-sm font-bold bg-[#051e3a] text-white rounded-xl hover:bg-[#082040] transition-colors disabled:opacity-50">
                  Continue
                </button>
              ) : (
                <button
                  onClick={handleSubmit}
                  disabled={submitLoading || !selectedSlot}
                  className="px-6 py-2.5 text-sm font-bold bg-[#051e3a] text-white rounded-xl hover:bg-[#082040] transition-colors disabled:opacity-50 flex items-center gap-2">
                  {submitLoading && (
                    <Loader2 size={13} className="animate-spin" />
                  )}
                  Confirm Appointment
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

// ─── Blocked Time Modal ───────────────────────────────────────────────────────

function BlockedTimeModal({
  employees,
  prefill,
  onClose,
  onSuccess,
}: {
  employees: any[];
  prefill: SlotClick;
  onClose: () => void;
  onSuccess: () => void;
}) {
  const pad = (n: number) => String(n).padStart(2, "0");
  const startHH = pad(prefill.time.getHours());
  const startMM = pad(prefill.time.getMinutes());
  const endH = prefill.time.getHours() + 1;
  const defaultEndTime = `${pad(endH >= 24 ? 23 : endH)}:${endH >= 24 ? "59" : startMM}`;

  const [form, setForm] = useState({
    employee_id: prefill.column?._id || (employees[0]?._id ?? ""),
    date: fmtISO(prefill.date),
    start_time: `${startHH}:${startMM}`,
    end_time: defaultEndTime,
    note: "",
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async () => {
    if (!form.employee_id || !form.date || !form.start_time || !form.end_time) {
      setError("Employee, date, start and end time are required.");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const [sh, sm] = form.start_time.split(":").map(Number);
      const [eh, em] = form.end_time.split(":").map(Number);
      const startDate = new Date(form.date);
      startDate.setHours(sh, sm, 0, 0);
      const endDate = new Date(form.date);
      endDate.setHours(eh, em, 0, 0);

      if (endDate <= startDate) {
        setError("End time must be after start time.");
        setLoading(false);
        return;
      }

      const res = await fetch("/api/employees/time-off", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          employee_id: form.employee_id,
          type: "Blocked",
          start_time: startDate.toISOString(),
          end_time: endDate.toISOString(),
          description: form.note || undefined,
          approved: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to block time");
      onSuccess();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  const inputCls =
    "w-full bg-gray-50 border border-gray-200 text-gray-900 text-sm rounded-lg px-3 py-2 focus:outline-none focus:border-red-500 transition-colors";

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:justify-end bg-black/50 p-0 sm:p-4"
      onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="bg-white border border-gray-200 rounded-t-2xl sm:rounded-2xl w-full sm:w-96 shadow-2xl overflow-hidden">
        <div className="h-1 bg-red-500" />
        <div className="p-5">
          <div className="flex items-center justify-between mb-5">
            <div className="flex items-center gap-2.5">
              <Ban size={16} className="text-red-400" />
              <h3 className="text-base font-bold text-gray-900">
                Add Blocked Time
              </h3>
            </div>
            <button
              onClick={onClose}
              className="text-gray-500 hover:text-gray-900 transition-colors">
              <X size={16} />
            </button>
          </div>

          <div className="space-y-3.5">
            <div>
              <label className="text-[11px] font-bold text-gray-400 uppercase tracking-wider block mb-1.5">
                Employee <span className="text-red-400">*</span>
              </label>
              <select
                value={form.employee_id}
                onChange={(e) =>
                  setForm({ ...form, employee_id: e.target.value })
                }
                className={inputCls}>
                <option value="">Select employee</option>
                {employees.map((emp) => (
                  <option key={emp._id} value={emp._id}>
                    {emp.full_name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-[11px] font-bold text-gray-400 uppercase tracking-wider block mb-1.5">
                Date <span className="text-red-400">*</span>
              </label>
              <input
                type="date"
                value={form.date}
                onChange={(e) => setForm({ ...form, date: e.target.value })}
                className={inputCls}
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="text-[11px] font-bold text-gray-400 uppercase tracking-wider block mb-1.5">
                  Start <span className="text-red-400">*</span>
                </label>
                <input
                  type="time"
                  value={form.start_time}
                  onChange={(e) =>
                    setForm({ ...form, start_time: e.target.value })
                  }
                  className={inputCls}
                />
              </div>
              <div>
                <label className="text-[11px] font-bold text-gray-400 uppercase tracking-wider block mb-1.5">
                  End <span className="text-red-400">*</span>
                </label>
                <input
                  type="time"
                  value={form.end_time}
                  onChange={(e) =>
                    setForm({ ...form, end_time: e.target.value })
                  }
                  className={inputCls}
                />
              </div>
            </div>

            <div>
              <label className="text-[11px] font-bold text-gray-400 uppercase tracking-wider block mb-1.5">
                Note
              </label>
              <textarea
                value={form.note}
                onChange={(e) => setForm({ ...form, note: e.target.value })}
                rows={2}
                placeholder="Reason for blocking (optional)…"
                className={cn(
                  inputCls,
                  "placeholder:text-gray-600 resize-none",
                )}
              />
            </div>

            {error && (
              <p className="text-xs text-red-400 bg-red-500/10 px-3 py-2 rounded-lg">
                {error}
              </p>
            )}
          </div>

          <div className="flex gap-2.5 mt-5">
            <button
              onClick={onClose}
              className="flex-1 py-2.5 text-sm font-semibold text-gray-400 border border-gray-200 rounded-xl hover:bg-gray-50 transition-colors">
              Cancel
            </button>
            <button
              onClick={handleSubmit}
              disabled={loading}
              className="flex-1 py-2.5 text-sm font-bold bg-[#B42318] text-white rounded-xl hover:bg-[#9A1C12] transition-colors disabled:opacity-50 flex items-center justify-center gap-2">
              {loading && <Loader2 size={13} className="animate-spin" />}
              Block Time
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Mobile Day Tabs ──────────────────────────────────────────────────────────

// ─── Week strip (phones) ──────────────────────────────────────────────────────

function WeekStrip({
  weekDays,
  selected,
  counts,
  onSelect,
}: {
  weekDays: Date[];
  selected: Date;
  counts: Record<string, number>;
  onSelect: (d: Date) => void;
}) {
  return (
    <div className="grid grid-cols-7 gap-1 px-3 pb-3">
      {weekDays.map((d) => {
        const todayFlag = isToday(d);
        const active = sameDay(d, selected);
        const count = counts[fmtISO(d)] ?? 0;
        return (
          <button
            key={fmtISO(d)}
            type="button"
            onClick={() => onSelect(d)}
            aria-pressed={active}
            aria-label={`${d.toLocaleDateString("en-AU", { weekday: "long", day: "numeric", month: "long" })}, ${count} booking${count === 1 ? "" : "s"}`}
            className={cn(
              "flex h-[60px] flex-col items-center justify-center gap-0.5 rounded-2xl text-center transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-wha-blue",
              active ? "bg-wha-navy text-white" : todayFlag ? "bg-wha-ice text-wha-blue-dark" : "text-wha-navy",
            )}>
            <span className={cn("text-xs font-semibold leading-none", !active && !todayFlag && "text-wha-muted")}>
              {DAY_SHORT[d.getDay()]}
            </span>
            <span className="font-display text-base font-bold leading-5">{d.getDate()}</span>
            <span
              aria-hidden="true"
              className={cn("h-1 w-1 rounded-full", count ? (active ? "bg-white" : "bg-wha-blue") : "bg-transparent")}
            />
          </button>
        );
      })}
    </div>
  );
}

// ─── Main Calendar ────────────────────────────────────────────────────────────

function CalendarSkeleton() {
  return (
    <div className="flex flex-col bg-white sm:h-[calc(100dvh-60px)]" aria-busy="true" aria-label="Loading calendar">
      <div className="flex flex-col gap-3 border-b border-wha-line px-4 py-4 lg:px-7">
        <div className="flex items-center gap-3">
          <Skeleton className="h-10 w-24 rounded-full" />
          <Skeleton className="h-8 w-64 rounded-lg" />
          <div className="flex-1" />
          <Skeleton className="hidden h-10 w-56 rounded-full sm:block" />
          <Skeleton className="h-10 w-24 rounded-full" />
        </div>
        <div className="flex items-center gap-2">
          {[88, 96, 80, 104].map((w, i) => (
            <Skeleton key={i} className="h-9 rounded-full" style={{ width: w }} />
          ))}
        </div>
      </div>
      <div className="hidden min-h-0 flex-1 overflow-hidden sm:flex">
        <div className="shrink-0" style={{ width: GUTTER_W }} />
        {[0, 1, 2, 3].map((ci) => (
          <div key={ci} className="flex-1" style={{ borderLeft: `1px solid ${LINE}` }}>
            <div className="flex items-center gap-2.5 px-3 py-2.5" style={{ borderBottom: `1px solid ${LINE}` }}>
              <Skeleton className="h-9 w-9 rounded-full" />
              <Skeleton className="h-4 w-24 rounded" />
            </div>
            <div className="flex flex-col gap-3 p-2">
              {[56, 88, 48].map((h, ri) => (
                <Skeleton key={ri} className="w-full rounded-lg" style={{ height: h, marginTop: (ci + ri) % 2 ? 40 : 12 }} />
              ))}
            </div>
          </div>
        ))}
      </div>
      <div className="flex flex-col gap-2.5 p-4 sm:hidden">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-[76px] w-full rounded-2xl" />
        ))}
      </div>
    </div>
  );
}

const VIEWS: { key: CalendarView; label: string }[] = [
  { key: "day", label: "Day" },
  { key: "week", label: "Week" },
  { key: "month", label: "Month" },
];

/** First working minute across the columns on a day, for where to scroll to. */
function firstShiftMinute(columns: any[], dateStr: string, mode: CalendarMode): number | null {
  const starts: number[] = [];
  for (const col of columns) {
    const zones = mode === "employee" ? getUnavailableZones(col, dateStr) : getResourceUnavailableZones(col, dateStr);
    // The first closed zone starting at midnight ends where the day opens.
    const lead = zones.find((z) => z.topPx === 0);
    if (!lead) starts.push(0);
    else if (lead.heightPx < 24 * HOUR_H) starts.push((lead.heightPx / HOUR_H) * 60);
  }
  return starts.length ? Math.min(...starts) : null;
}

export default function Calendar() {
  const [view, setView] = useState<CalendarView>("day");
  const [mode, setMode] = useState<CalendarMode>("employee");
  const [currentDate, setCurrentDate] = useState(() => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d;
  });
  const [filterId, setFilterId] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [selectedBooking, setSelectedBooking] = useState<any>(null);
  const [slotClick, setSlotClick] = useState<SlotClick | null>(null);
  const [connectOpen, setConnectOpen] = useState(false);
  const [openModal, setOpenModal] = useState<
    "appointment" | "blocked_time" | null
  >(null);
  const [modalPrefill, setModalPrefill] = useState<SlotClick>({
    time: new Date(),
    date: new Date(),
    x: 0,
    y: 0,
  });
  const bizId = useBizId();

  const openAppointmentModal = (prefill?: SlotClick) => {
    setModalPrefill(
      prefill ?? { time: new Date(), date: currentDate, x: 0, y: 0 },
    );
    setSlotClick(null);
    setOpenModal("appointment");
  };
  const openBlockedTimeModal = (prefill?: SlotClick) => {
    setModalPrefill(
      prefill ?? { time: new Date(), date: currentDate, x: 0, y: 0 },
    );
    setSlotClick(null);
    setOpenModal("blocked_time");
  };
  const closeModal = () => setOpenModal(null);

  const { data: empData, isLoading: empLoading } = useGetEmployees();
  const { data: svcData } = useGetServices();

  const allEmployees = useMemo<any[]>(() => empData?.data ?? [], [empData]);
  const resourceServices = useMemo<any[]>(
    () =>
      (svcData?.data ?? []).filter(
        (s: any) =>
          s.service_type === "resource_based" ||
          s.service_type === "group_session",
      ),
    [svcData],
  );

  const monday = useMemo(() => getMonday(currentDate), [currentDate]);
  const weekDays = useMemo(
    () => Array.from({ length: 7 }, (_, i) => addDays(monday, i)),
    [monday],
  );
  // Month grid: whole weeks, Monday first, covering the month (5 or 6 rows).
  const monthDays = useMemo(() => {
    const first = new Date(currentDate.getFullYear(), currentDate.getMonth(), 1);
    const last = new Date(currentDate.getFullYear(), currentDate.getMonth() + 1, 0);
    const start = getMonday(first);
    const weeks = Math.ceil((Math.round((last.getTime() - start.getTime()) / 86_400_000) + 1) / 7);
    return Array.from({ length: weeks * 7 }, (_, i) => addDays(start, i));
  }, [currentDate]);

  // Day and week both load the week, so the phone's week strip can show which
  // days are busy; month loads its whole grid.
  const { startDate, endDate } = useMemo(() => {
    if (view === "month") return { startDate: fmtISO(monthDays[0]), endDate: fmtISO(monthDays[monthDays.length - 1]) };
    return { startDate: fmtISO(monday), endDate: fmtISO(addDays(monday, 6)) };
  }, [view, monday, monthDays]);

  const {
    data: bookingData,
    isLoading: bookingLoading,
    isFetching: bookingFetching,
    isError: bookingError,
    refetch,
  } = useGetCalendarBookings(startDate, endDate);

  // Fetch blocked times for current date range
  const [blockedTimes, setBlockedTimes] = useState<any[]>([]);
  const [deletingBlock, setDeletingBlock] = useState<any>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);

  const fetchBlockedTimes = (sd: string, ed?: string) => {
    fetch(
      `/api/employees/time-off?start_date=${sd}T00:00:00Z&end_date=${ed ?? sd}T23:59:59Z`,
    )
      .then((r) => r.json())
      .then((d) => {
        if (d.success) setBlockedTimes(d.data ?? []);
      })
      .catch(() => {});
  };

  useEffect(() => {
    if (startDate) fetchBlockedTimes(startDate, endDate);
  }, [startDate, endDate]);

  const handleBlockedTimeDelete = async () => {
    if (!deletingBlock) return;
    setDeleteLoading(true);
    try {
      const res = await fetch(`/api/employees/time-off/${deletingBlock._id}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setBlockedTimes((prev) =>
          prev.filter((bt) => bt._id !== deletingBlock._id),
        );
        setDeletingBlock(null);
      }
    } finally {
      setDeleteLoading(false);
    }
  };

  const columns = useMemo(() => {
    const source = mode === "employee" ? allEmployees : resourceServices;
    return filterId ? source.filter((s) => s._id === filterId) : source;
  }, [mode, allEmployees, resourceServices, filterId]);

  // The chips filter every view, not only the day columns.
  const allBookings = useMemo<any[]>(() => {
    const list: any[] = bookingData?.data ?? [];
    if (!filterId) return list;
    return list.filter((b) => {
      const id = mode === "employee" ? b.employee_id?._id || b.employee_id : b.service_id?._id || b.service_id;
      return String(id) === filterId;
    });
  }, [bookingData, filterId, mode]);
  const shownBlocked = useMemo(() => {
    if (!filterId || mode !== "employee") return blockedTimes;
    return blockedTimes.filter((bt) => String(bt.employee_id?._id || bt.employee_id) === filterId);
  }, [blockedTimes, filterId, mode]);

  const dayBookings = useMemo(
    () => allBookings.filter((b) => sameDay(new Date(b.start_time), currentDate)),
    [allBookings, currentDate],
  );
  const dayBlocked = useMemo(
    () => shownBlocked.filter((bt) => sameDay(new Date(bt.start_time), currentDate)),
    [shownBlocked, currentDate],
  );
  const countsByDay = useMemo(() => {
    const map: Record<string, number> = {};
    allBookings.forEach((b) => {
      const k = fmtISO(new Date(b.start_time));
      map[k] = (map[k] ?? 0) + 1;
    });
    return map;
  }, [allBookings]);

  const goToday = () => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    setCurrentDate(d);
  };
  const step = (dir: 1 | -1) =>
    setCurrentDate((d) => {
      if (view === "month") return new Date(d.getFullYear(), d.getMonth() + dir, 1);
      return view === "week" ? addDays(getMonday(d), 7 * dir) : addDays(d, dir);
    });
  const openDay = (d: Date) => {
    setCurrentDate(d);
    // On a phone the month stays up, with that day's list under it.
    if (view !== "month" || window.matchMedia("(min-width: 640px)").matches) setView("day");
  };

  const dateLabel = useMemo(() => {
    if (view === "day") return currentDate.toLocaleDateString("en-AU", { weekday: "long", day: "numeric", month: "long" });
    if (view === "month") return currentDate.toLocaleDateString("en-AU", { month: "long", year: "numeric" });
    const sun = addDays(monday, 6);
    const sameMonth = monday.getMonth() === sun.getMonth();
    return `${monday.toLocaleDateString("en-AU", sameMonth ? { day: "numeric" } : { day: "numeric", month: "short" })} – ${sun.toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" })}`;
  }, [view, currentDate, monday]);
  const phoneLabel = currentDate.toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short" });

  // What the visible range holds, in words.
  const summary = useMemo(() => {
    const list = view === "day" ? dayBookings : allBookings.filter((b) => view !== "month" || new Date(b.start_time).getMonth() === currentDate.getMonth());
    const pending = list.filter((b) => b.status === "pending").length;
    if (!list.length) return view === "day" ? "No bookings" : view === "week" ? "No bookings this week" : "No bookings this month";
    return `${list.length} booking${list.length === 1 ? "" : "s"}${pending ? ` · ${pending} waiting to confirm` : ""}`;
  }, [view, dayBookings, allBookings, currentDate]);

  // Open the grid at the start of the working day (or just before now, today).
  const dateKey = fmtISO(currentDate);
  const ready = !empLoading;
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || view === "month" || !ready) return;
    const opens = view === "day" ? firstShiftMinute(columns, dateKey, mode) : null;
    const nowMin = new Date().getHours() * 60 + new Date().getMinutes();
    const showsToday = view === "day" ? isToday(currentDate) : weekDays.some(isToday);
    let minute = opens ?? 8 * 60;
    if (showsToday && nowMin > minute + 180) minute = nowMin - 90;
    el.scrollTop = Math.max(0, ((minute - 30) / 60) * HOUR_H);
    // Only when the day, view or team changes, not on every data refresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, dateKey, mode, ready, columns.length]);

  if (empLoading && !empData) return <CalendarSkeleton />;

  const loading = bookingLoading || empLoading;
  const navBtn =
    "flex h-10 w-10 items-center justify-center rounded-full border border-wha-line bg-white text-wha-navy hover:bg-wha-ice-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-wha-blue";
  const seg = (active: boolean) =>
    cn(
      "h-8 rounded-full px-3.5 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-wha-blue",
      active ? "bg-white text-wha-navy shadow-[0_1px_3px_rgba(5,30,58,0.18)]" : "text-wha-muted hover:text-wha-navy",
    );
  const prevLabel = view === "day" ? "Previous day" : view === "week" ? "Previous week" : "Previous month";
  const nextLabel = view === "day" ? "Next day" : view === "week" ? "Next week" : "Next month";

  return (
    <div className="flex flex-col bg-white font-sans text-wha-navy sm:h-[calc(100dvh-60px)]">
      {/* ── Toolbar ── */}
      <div className="shrink-0 border-b border-wha-line bg-white">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2.5 px-4 pt-4 lg:px-7">
          <div className="flex items-center gap-1.5">
            <button type="button" onClick={() => step(-1)} aria-label={prevLabel} className={navBtn}>
              <ChevronLeft size={18} aria-hidden="true" />
            </button>
            <button type="button" onClick={() => step(1)} aria-label={nextLabel} className={navBtn}>
              <ChevronRight size={18} aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={goToday}
              className="h-10 rounded-full border border-wha-line bg-white px-4 text-sm font-semibold text-wha-navy hover:bg-wha-ice-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-wha-blue">
              Today
            </button>
          </div>

          <div className="min-w-0 flex-1 basis-[180px]">
            <h1 className="m-0 truncate font-display text-xl font-bold leading-7 text-wha-navy sm:text-2xl sm:leading-8" aria-live="polite">
              <span className="sm:hidden">{view === "month" ? dateLabel : phoneLabel}</span>
              <span className="hidden sm:inline">{dateLabel}</span>
            </h1>
            <p className="m-0 flex items-center gap-1.5 text-sm leading-5 text-wha-muted">
              {loading ? "Loading bookings…" : bookingError ? "Bookings didn’t load" : summary}
              {bookingFetching && !loading ? <Loader2 size={13} className="animate-spin" aria-label="Updating" /> : null}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <div role="group" aria-label="Calendar view" className="flex h-10 items-center gap-0.5 rounded-full bg-[#EEF2F8] p-1">
              {VIEWS.map((v) => (
                <button
                  key={v.key}
                  type="button"
                  aria-pressed={view === v.key}
                  onClick={() => setView(v.key)}
                  className={cn(seg(view === v.key), v.key === "week" && "hidden sm:block")}>
                  {v.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setConnectOpen(true)}
              disabled={!bizId}
              title="Show these bookings in Google Calendar, Apple Calendar or Outlook"
              className="flex h-10 items-center gap-1.5 rounded-full border-[1.5px] border-wha-navy bg-white px-3.5 text-sm font-semibold text-wha-navy hover:bg-wha-ice-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-wha-blue disabled:opacity-50">
              <CalendarSync size={16} aria-hidden="true" />
              <span className="hidden md:inline">Connect calendar</span>
              <span className="md:hidden">Sync</span>
            </button>
            <AddDropdown
              onAddAppointment={() => openAppointmentModal()}
              onAddBlockedTime={() => openBlockedTimeModal()}
            />
          </div>
        </div>

        {/* Who to show: the colour key doubles as the filter */}
        <div className="flex items-center gap-2.5 px-4 py-3 lg:px-7">
          {resourceServices.length > 0 && (
            <div role="group" aria-label="Group bookings by" className="flex h-9 shrink-0 items-center gap-0.5 rounded-full bg-[#EEF2F8] p-0.5">
              {(["employee", "resource"] as CalendarMode[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  aria-pressed={mode === m}
                  onClick={() => {
                    setMode(m);
                    setFilterId(null);
                  }}
                  className={cn(seg(mode === m), "flex items-center gap-1.5")}>
                  {m === "employee" ? <Users size={14} aria-hidden="true" /> : <Package size={14} aria-hidden="true" />}
                  {m === "employee" ? "Team" : "Resources"}
                </button>
              ))}
            </div>
          )}
          <FilterChips
            employees={allEmployees}
            services={resourceServices}
            mode={mode}
            selectedId={filterId}
            onSelect={setFilterId}
          />
        </div>

        {view !== "month" && (
          <div className="sm:hidden">
            <WeekStrip weekDays={weekDays} selected={currentDate} counts={countsByDay} onSelect={setCurrentDate} />
          </div>
        )}
      </div>

      {bookingError && (
        <div role="alert" className="flex shrink-0 flex-wrap items-center gap-3 bg-[#FDECEC] px-4 py-3 text-sm font-semibold text-[#8A1C1C] lg:px-7">
          <span className="min-w-0 flex-1">We couldn’t load your bookings, so the calendar may be missing some. Check your connection and try again.</span>
          <button
            type="button"
            onClick={() => refetch()}
            className="h-9 rounded-full bg-[#8A1C1C] px-4 text-sm font-semibold text-white">
            Try again
          </button>
        </div>
      )}

      {/* ── Desktop and tablet: the grid, scrolling inside the page ── */}
      <div ref={scrollRef} className={cn("hidden min-h-0 flex-1 sm:flex", view === "month" ? "overflow-y-auto" : "overflow-auto")}>
        {view === "day" ? (
          <DayView
            date={currentDate}
            columns={columns}
            bookings={dayBookings}
            blockedTimes={dayBlocked}
            mode={mode}
            onBookingClick={setSelectedBooking}
            onBlockedTimeClick={setDeletingBlock}
            onSlotClick={setSlotClick}
          />
        ) : view === "week" ? (
          <WeekView
            weekDays={weekDays}
            bookings={allBookings}
            blockedTimes={shownBlocked}
            mode={mode}
            onBookingClick={setSelectedBooking}
            onBlockedTimeClick={setDeletingBlock}
            onSlotClick={setSlotClick}
            onDayClick={openDay}
          />
        ) : (
          <MonthView
            days={monthDays}
            month={currentDate.getMonth()}
            selected={currentDate}
            bookings={allBookings}
            mode={mode}
            onDayClick={openDay}
            onBookingClick={setSelectedBooking}
          />
        )}
      </div>

      {/* ── Phones: a month of dots when asked for, then the day as a list ── */}
      <div className="sm:hidden">
        {view === "month" && (
          <div className="border-b border-wha-line">
            <MonthView
              days={monthDays}
              month={currentDate.getMonth()}
              selected={currentDate}
              bookings={allBookings}
              mode={mode}
              onDayClick={openDay}
              onBookingClick={setSelectedBooking}
            />
          </div>
        )}
        {view === "month" && (
          <p className="m-0 px-4 pt-4 font-display text-base font-bold text-wha-navy">
            {currentDate.toLocaleDateString("en-AU", { weekday: "long", day: "numeric", month: "long" })}
          </p>
        )}
        <AgendaList
          date={currentDate}
          bookings={dayBookings}
          blockedTimes={dayBlocked}
          mode={mode}
          loading={loading}
          onBookingClick={setSelectedBooking}
          onBlockedTimeClick={setDeletingBlock}
          onAdd={() => openAppointmentModal()}
        />
      </div>

      {connectOpen && bizId && (
        <ConnectCalendar
          endpoint={`/api/mobile/v1/businesses/${bizId}/calendar-feed`}
          what="Your bookings"
          privacy="Anyone who has it can see your bookings, including customer names."
          onClose={() => setConnectOpen(false)}
        />
      )}

      {slotClick && (
        <SlotContextMenu
          slot={slotClick}
          onAddAppointment={() => openAppointmentModal(slotClick)}
          onAddBlockedTime={() => openBlockedTimeModal(slotClick)}
          onClose={() => setSlotClick(null)}
        />
      )}

      {openModal === "appointment" && (
        <AppointmentWizard
          employees={allEmployees}
          services={svcData?.data ?? []}
          prefill={modalPrefill}
          onClose={closeModal}
          onSuccess={() => {
            closeModal();
            refetch();
          }}
        />
      )}

      {openModal === "blocked_time" && (
        <BlockedTimeModal
          employees={allEmployees}
          prefill={modalPrefill}
          onClose={closeModal}
          onSuccess={() => {
            closeModal();
            refetch();
            if (startDate) fetchBlockedTimes(startDate, endDate);
          }}
        />
      )}

      {deletingBlock && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[rgba(5,30,58,0.45)] p-4"
          onClick={(e) =>
            e.target === e.currentTarget && setDeletingBlock(null)
          }>
          <div role="alertdialog" aria-modal="true" aria-labelledby="remove-block-title" className="w-full max-w-sm rounded-3xl bg-white p-5 shadow-2xl">
            <h3 id="remove-block-title" className="m-0 font-display text-lg font-bold text-wha-navy">
              Remove this blocked time?
            </h3>
            <p className="m-0 mt-1 text-sm leading-5 text-wha-muted">
              {fmtTime(new Date(deletingBlock.start_time))} –{" "}
              {fmtTime(new Date(deletingBlock.end_time))}
              {deletingBlock.description && ` · ${deletingBlock.description}`}. Customers will be able to book this time again.
            </p>
            <div className="mt-4 flex gap-2.5">
              <button
                type="button"
                onClick={() => setDeletingBlock(null)}
                className="h-11 flex-1 rounded-full border-[1.5px] border-wha-line bg-white text-sm font-semibold text-wha-navy hover:bg-wha-ice-2">
                Keep it
              </button>
              <button
                type="button"
                onClick={handleBlockedTimeDelete}
                disabled={deleteLoading}
                className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-full bg-[#B42318] text-sm font-semibold text-white hover:bg-[#9A1C12] disabled:opacity-60">
                {deleteLoading && (
                  <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                )}
                Remove
              </button>
            </div>
          </div>
        </div>
      )}

      {selectedBooking && (
        <BookingDetailPanel
          booking={selectedBooking}
          mode={mode}
          allEmployees={allEmployees}
          onClose={() => setSelectedBooking(null)}
          onRefresh={() => {
            refetch();
            setSelectedBooking(null);
          }}
        />
      )}
    </div>
  );
}
