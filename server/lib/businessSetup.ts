import IdentityVerification from "@/server/models/IdentityVerification.model";

// Rules for a business's lifecycle: the go-live checklist, who can see it
// publicly, and input checks shared by the mobile business routes.

// ---------------------------------------------------------------------------
// Public visibility
// ---------------------------------------------------------------------------

/**
 * Which businesses public pages may show. New businesses appear once live.
 * Businesses carried over from legacy accounts that were never verified
 * (status in_review, legacy) stay visible, as they always were on the web.
 * Drafts, rejected and closed businesses are hidden.
 */
export const PUBLICLY_VISIBLE = {
  $or: [{ status: "live" }, { status: "in_review", "verification.legacy": true }],
};

/** Add the visibility rule to a query filter (keeps any $or the filter has). */
export function withPublicVisibility<T extends Record<string, any>>(filter: T): T & { $and: any[] } {
  return { ...filter, $and: [...(filter.$and ?? []), PUBLICLY_VISIBLE] };
}

export function isPubliclyVisible(b: { status?: string; verification?: { legacy?: boolean } }): boolean {
  return b.status === "live" || (b.status === "in_review" && !!b.verification?.legacy);
}

// ---------------------------------------------------------------------------
// Checklist
// ---------------------------------------------------------------------------

export const SETUP_KEYS = ["basic", "contact", "photos", "payout", "id"] as const;
export type SetupKey = (typeof SETUP_KEYS)[number];
export const PHOTOS_MIN = 3;

export type ChecklistItem = {
  key: SetupKey;
  done: boolean;
  required: boolean;
  /** What is still missing, as field names. */
  missing: string[];
};

export type Checklist = {
  items: ChecklistItem[];
  required_done: number;
  required_total: number;
  /** Every required item done and the business can be (re)submitted. */
  can_submit: boolean;
};

/** Identity checks that count as done: submitted and being checked, or passed. */
const ID_DONE = ["processing", "verified"];

/** The check that counts: the latest submitted or passed one, else the latest of any status. */
export async function latestIdentity(businessId: string) {
  const done = await IdentityVerification.findOne({ business_id: businessId, status: { $in: ID_DONE } })
    .sort({ createdAt: -1 })
    .lean<any>();
  return done ?? IdentityVerification.findOne({ business_id: businessId }).sort({ createdAt: -1 }).lean<any>();
}

export function computeChecklist(b: any, identity: any | null): Checklist {
  const has = (v: unknown) => typeof v === "string" ? v.trim().length > 0 : v != null;
  const missingOf = (pairs: [string, boolean][]) => pairs.filter(([, ok]) => !ok).map(([k]) => k);

  const where = b.mode === "mobile" ? has(b.service_area?.base_city) || has(b.city) : has(b.location);
  const basic = missingOf([
    ["name", has(b.business_name)],
    ["categories", (b.categories?.length ?? 0) > 0],
    [b.mode === "mobile" ? "base_city" : "address", where],
  ]);
  const contact = missingOf([
    ["phone", has(b.phone_number)],
    ["email", has(b.email)],
    ["abn", isValidAbn(b.abn_number)],
  ]);
  const photos = missingOf([
    ["photos", (b.venue_images?.length ?? 0) >= PHOTOS_MIN],
    ["about", has(b.about)],
  ]);
  const payout = missingOf([["payouts", !!b.payouts?.details_submitted]]);
  const id = missingOf([["owner_id", !!identity && ID_DONE.includes(identity.status)]]);

  const items: ChecklistItem[] = [
    { key: "basic", required: true, missing: basic, done: !basic.length },
    { key: "contact", required: true, missing: contact, done: !contact.length },
    { key: "photos", required: true, missing: photos, done: !photos.length },
    { key: "payout", required: false, missing: payout, done: !payout.length },
    { key: "id", required: false, missing: id, done: !id.length },
  ];
  const required = items.filter((i) => i.required);
  const required_done = required.filter((i) => i.done).length;
  return {
    items,
    required_done,
    required_total: required.length,
    can_submit: required_done === required.length && (b.status === "draft" || b.status === "rejected"),
  };
}

// ---------------------------------------------------------------------------
// Input checks
// ---------------------------------------------------------------------------

/** Australian Business Number: 11 digits with a valid check sum (spaces allowed). */
export function isValidAbn(raw: unknown): boolean {
  if (typeof raw !== "string") return false;
  const digits = raw.replace(/\s+/g, "");
  if (!/^\d{11}$/.test(digits)) return false;
  const weights = [10, 1, 3, 5, 7, 9, 11, 13, 15, 17, 19];
  const sum = digits
    .split("")
    .map(Number)
    .reduce((acc, d, i) => acc + (i === 0 ? d - 1 : d) * weights[i], 0);
  return sum % 89 === 0;
}

export function escapeRegex(text: string) {
  return text.replace(/[-/\\^$*+?.()|[\]{}]/g, "\\$&");
}

// ---------------------------------------------------------------------------
// Pause
// ---------------------------------------------------------------------------

const TZ = "Australia/Sydney";

/** Offset of a time zone from UTC at an instant, in minutes ("GMT+11:00" → 660). */
function tzOffsetMinutes(at: Date, timeZone: string): number {
  const name = new Intl.DateTimeFormat("en-AU", { timeZone, timeZoneName: "longOffset" })
    .formatToParts(at)
    .find((p) => p.type === "timeZoneName")?.value ?? "GMT";
  const m = name.match(/GMT([+-])(\d{2}):?(\d{2})?/);
  if (!m) return 0;
  return (m[1] === "-" ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3] ?? 0));
}

/** Start and end of a calendar day in Sydney time, `dayOffset` days from today. */
export function sydneyDay(dayOffset: number, now = new Date()): { from: Date; to: Date } {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" })
      .formatToParts(now)
      .filter((p) => p.type !== "literal")
      .map((p) => [p.type, Number(p.value)]),
  ) as { year: number; month: number; day: number };
  const midnightUtc = Date.UTC(parts.year, parts.month - 1, parts.day + dayOffset);
  const start = new Date(midnightUtc - tzOffsetMinutes(new Date(midnightUtc), TZ) * 60000);
  const nextUtc = Date.UTC(parts.year, parts.month - 1, parts.day + dayOffset + 1);
  const end = new Date(nextUtc - tzOffsetMinutes(new Date(nextUtc), TZ) * 60000 - 1);
  return { from: start, to: end };
}

/** True while new bookings are paused. */
export function isPaused(pause: { kind?: string | null; from?: Date | null; to?: Date | null } | null | undefined, at = new Date()): boolean {
  if (!pause?.kind) return false;
  const from = pause.from ? new Date(pause.from) : null;
  const to = pause.to ? new Date(pause.to) : null;
  if (from && at < from) return false;
  if (to && at > to) return false;
  return true;
}
