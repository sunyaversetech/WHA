import { getEventCalendarDate } from "@/lib/event-date";

// Time helpers for the What's On feed. Events store a calendar date plus local
// "HH:mm" times with no time zone; the venue's zone is worked out from its
// coordinates. Days ("today", "this weekend", day headings) are the viewer's,
// in the zone the app sends (or the zone of the place being browsed).

export const DEFAULT_TZ = "Australia/Sydney";
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAY_MS = 86_400_000;

export function isValidTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en-AU", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/**
 * The time zone of a point in Australia, by state borders (close enough for
 * event times: it only has to pick the right state). Null outside Australia.
 * VIC, TAS, NSW and the ACT share Sydney's offsets all year.
 */
export function auTimeZone(lat: number | null | undefined, lng: number | null | undefined): string | null {
  if (lat == null || lng == null || !Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat > -9 || lat < -44.5 || lng < 112 || lng > 154.5) return null;
  if (lng < 129) return "Australia/Perth";
  if (lng < 138) return lat > -26 ? "Australia/Darwin" : "Australia/Adelaide";
  if (lng < 141) return lat > -26 ? "Australia/Brisbane" : "Australia/Adelaide";
  // The QLD/NSW border runs from 29°S at 141°E to about 28.2°S at the coast.
  const border = -29 + ((lng - 141) * 0.83) / 12.5;
  return lat > border ? "Australia/Brisbane" : "Australia/Sydney";
}

type Parts = { year: number; month: number; day: number; hour: number; minute: number; weekday: number };

const partFormatters = new Map<string, Intl.DateTimeFormat>();
function partsIn(at: Date, tz: string): Parts {
  let f = partFormatters.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
      weekday: "short",
    });
    partFormatters.set(tz, f);
  }
  const p: Record<string, string> = {};
  for (const x of f.formatToParts(at)) if (x.type !== "literal") p[x.type] = x.value;
  return {
    year: Number(p.year),
    month: Number(p.month),
    day: Number(p.day),
    hour: Number(p.hour) % 24,
    minute: Number(p.minute),
    weekday: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(p.weekday),
  };
}

/** Offset of a zone from UTC at an instant, in milliseconds. */
function offsetMs(at: Date, tz: string): number {
  const p = partsIn(at, tz);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
  return asUtc - Math.floor(at.getTime() / 60000) * 60000;
}

/** The instant a local date and "HH:mm" time happen in a zone. */
export function zonedTime(date: string, time: string, tz: string): Date {
  const [y, m, d] = date.split("-").map(Number);
  const [hh, mm] = time.split(":").map(Number);
  const wall = Date.UTC(y, m - 1, d, hh, mm);
  let t = wall - offsetMs(new Date(wall), tz);
  const again = wall - offsetMs(new Date(t), tz);
  if (again !== t) t = again;
  return new Date(t);
}

/** "YYYY-MM-DD" of an instant in a zone. */
export function localDate(at: Date, tz: string): string {
  const p = partsIn(at, tz);
  return `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
}

export function localHour(at: Date, tz: string): number {
  return partsIn(at, tz).hour;
}

export function addDays(date: string, n: number): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

export function dayStart(date: string, tz: string): Date {
  return zonedTime(date, "00:00", tz);
}

function weekdayOf(date: string): number {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** "Fri 4 Dec" */
export function fmtDay(date: string): string {
  const [, m, d] = date.split("-").map(Number);
  return `${WEEKDAYS[weekdayOf(date)].slice(0, 3)} ${d} ${MONTHS[m - 1]}`;
}

/** "7:30 pm" in a zone. */
export function fmtTime(at: Date, tz: string): string {
  const p = partsIn(at, tz);
  return `${p.hour % 12 || 12}:${String(p.minute).padStart(2, "0")} ${p.hour < 12 ? "am" : "pm"}`;
}

/** Heading for a day of events: Today/Tonight, Tomorrow, a weekday this week, else "Sat 12 Dec". */
export function dayTitle(date: string, now: Date, tz: string): string {
  const today = localDate(now, tz);
  const diff = Math.round((Date.parse(date) - Date.parse(today)) / DAY_MS);
  if (diff <= 0) return localHour(now, tz) >= 17 ? "Tonight" : "Today";
  if (diff === 1) return "Tomorrow";
  if (diff < 7) return WEEKDAYS[weekdayOf(date)];
  return fmtDay(date);
}

/** "Ends in 5h", "Ends Sun", "Ends 31 Jan". */
export function endsText(at: Date, now: Date, tz: string): string {
  const ms = at.getTime() - now.getTime();
  if (ms <= 0) return "Ended";
  if (ms < DAY_MS) return `Ends in ${Math.max(1, Math.round(ms / 3_600_000))}h`;
  const date = localDate(at, tz);
  const diff = Math.round((Date.parse(date) - Date.parse(localDate(now, tz))) / DAY_MS);
  if (diff < 7) return `Ends ${WEEKDAYS[weekdayOf(date)].slice(0, 3)}`;
  const [, m, d] = date.split("-").map(Number);
  return `Ends ${d} ${MONTHS[m - 1]}`;
}

export type Lens = "today" | "weekend" | "any";
export const ANY_HORIZON_DAYS = 180;

/** The window a lens covers, in the viewer's zone. "any" runs from now to the horizon. */
export function lensWindow(lens: Lens, now: Date, tz: string): { from: Date; to: Date } {
  const today = localDate(now, tz);
  if (lens === "today") return { from: dayStart(today, tz), to: dayStart(addDays(today, 1), tz) };
  if (lens === "weekend") {
    const w = weekdayOf(today);
    const sat = w === 0 ? addDays(today, -1) : addDays(today, 6 - w);
    return { from: dayStart(w === 0 ? today : sat, tz), to: dayStart(addDays(sat, 2), tz) };
  }
  return { from: now, to: new Date(now.getTime() + ANY_HORIZON_DAYS * DAY_MS) };
}

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

export type EventWindow = {
  start: Date;
  end: Date;
  /** No start time was given: the event covers whole days. */
  allDay: boolean;
  /** Local calendar dates (venue zone) the event starts and ends on. */
  date: string;
  endDate: string;
  /** The "HH:mm" start time, if one was given. */
  time: string | null;
};

/**
 * When an event runs. With no end time a timed one-day event is taken to last
 * 3 hours; an untimed one lasts until the end of its last day.
 */
export function eventWindow(
  e: { dateRange?: { from?: unknown; to?: unknown } | null; date?: unknown; startTime?: string | null; endTime?: string | null },
  tz: string,
): EventWindow | null {
  const date = getEventCalendarDate(e.dateRange?.from ?? e.date ?? null);
  if (!date) return null;
  let endDate = getEventCalendarDate(e.dateRange?.to ?? null) ?? date;
  if (endDate < date) endDate = date;
  const st = typeof e.startTime === "string" && HHMM.test(e.startTime) ? e.startTime : null;
  const et = typeof e.endTime === "string" && HHMM.test(e.endTime) ? e.endTime : null;
  const start = zonedTime(date, st ?? "00:00", tz);
  let end: Date;
  if (et) {
    end = zonedTime(endDate, et, tz);
    if (end <= start) end = new Date(end.getTime() + DAY_MS);
  } else if (st && endDate === date) {
    end = new Date(start.getTime() + 3 * 3_600_000);
  } else {
    end = dayStart(addDays(endDate, 1), tz);
  }
  return { start, end, allDay: !st, date, endDate, time: st };
}
