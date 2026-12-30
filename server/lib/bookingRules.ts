import Business from "@/server/models/Business.model";
import { isPaused, isPubliclyVisible } from "./businessSetup";
import { computeAvailableSlotsForService, SLOT_STEP_MINUTES, type ComputeSlotsOptions, type SlotResult } from "./availableSlots";

// A business's own booking rules, applied when customers look for times and
// when they hold one: who can be booked at all, minimum notice, how far ahead,
// paused periods, the slot step and whether customers pick the team member.
// Businesses carried over from legacy accounts start with the website's rules
// (LEGACY_BOOKING_RULES), so their bookings work as before.

export type BookingPolicy = {
  business_id: string;
  min_notice_minutes: number;
  /** null: no limit. */
  book_ahead_days: number | null;
  slot_interval_minutes: number;
  customers_pick_member: boolean;
  pause: { kind?: string | null; from?: Date | null; to?: Date | null } | null;
};

export type BookingRefusal = "TOO_SOON" | "TOO_FAR_AHEAD" | "BOOKINGS_PAUSED";

export type BookingGate =
  | { ok: true; policy: BookingPolicy }
  | { ok: false; code: "BUSINESS_UNAVAILABLE" | "BOOKINGS_ELSEWHERE"; message: string; booking_link?: string | null };

export const REFUSAL_MESSAGES: Record<BookingRefusal | "BUSINESS_UNAVAILABLE" | "BOOKINGS_ELSEWHERE", string> = {
  BUSINESS_UNAVAILABLE: "This business isn't taking bookings on WHA",
  BOOKINGS_ELSEWHERE: "This business takes bookings on its own website",
  TOO_SOON: "This time is too soon to book",
  TOO_FAR_AHEAD: "This time is too far ahead to book",
  BOOKINGS_PAUSED: "Bookings are paused at this time",
};

/** Whether a business takes bookings in WHA, and on what rules. */
export async function bookingPolicyFor(businessId: string): Promise<BookingGate> {
  const b: any = await Business.findById(businessId)
    .select("status verification isblocked booking_model booking_link booking_rules pause")
    .lean()
    .catch(() => null);
  if (!b || !isPubliclyVisible(b) || b.isblocked) {
    return { ok: false, code: "BUSINESS_UNAVAILABLE", message: REFUSAL_MESSAGES.BUSINESS_UNAVAILABLE };
  }
  if (b.booking_model === "listed") {
    return { ok: false, code: "BOOKINGS_ELSEWHERE", message: REFUSAL_MESSAGES.BOOKINGS_ELSEWHERE, booking_link: b.booking_link ?? null };
  }
  const r = b.booking_rules ?? {};
  return {
    ok: true,
    policy: {
      business_id: String(b._id),
      min_notice_minutes: typeof r.min_notice_minutes === "number" ? r.min_notice_minutes : 0,
      book_ahead_days: typeof r.book_ahead_days === "number" ? r.book_ahead_days : null,
      slot_interval_minutes: typeof r.slot_interval_minutes === "number" ? r.slot_interval_minutes : SLOT_STEP_MINUTES,
      customers_pick_member: r.customers_pick_member !== false,
      pause: b.pause?.kind ? b.pause : null,
    },
  };
}

/**
 * Holding a time allows this much slack on the notice rule: the list of times
 * the customer picked from may be a few minutes old.
 */
export const HOLD_GRACE_MINUTES = 10;

/** Why a time starting at `start` can't be booked now, or null when it can. */
export function slotRefusal(
  policy: BookingPolicy,
  start: Date,
  now = new Date(),
  graceMinutes = 0,
): BookingRefusal | null {
  if (start.getTime() < now.getTime() + (policy.min_notice_minutes - graceMinutes) * 60_000) return "TOO_SOON";
  if (policy.book_ahead_days !== null && start.getTime() > now.getTime() + policy.book_ahead_days * 86_400_000) {
    return "TOO_FAR_AHEAD";
  }
  if (isPaused(policy.pause, start)) return "BOOKINGS_PAUSED";
  return null;
}

/**
 * Times a customer may book for one service on one date: the slot engine run
 * with the business's step, then the business's rules applied to each time.
 */
export async function bookableSlots(
  service: any,
  policy: BookingPolicy,
  opts: Omit<ComputeSlotsOptions, "step_minutes">,
): Promise<SlotResult> {
  const result = await computeAvailableSlotsForService(service, {
    ...opts,
    employee_id: policy.customers_pick_member ? opts.employee_id : undefined,
    step_minutes: policy.slot_interval_minutes,
  });
  const now = new Date();
  const available_slots = result.available_slots.filter((s) => !slotRefusal(policy, new Date(s), now));
  if (!result.slot_remaining) return { available_slots };
  const keep = new Set(available_slots);
  return {
    available_slots,
    slot_remaining: Object.fromEntries(Object.entries(result.slot_remaining).filter(([k]) => keep.has(k))),
  };
}

/**
 * Times the business itself may put an appointment in (walk-ins, phone
 * bookings): the same slot engine, so working hours, existing bookings and
 * blocked time still count, but none of the customer rules. A business that
 * is still a draft, paused, or asks for notice can fill its own calendar.
 */
export async function staffSlots(
  service: any,
  opts: Omit<ComputeSlotsOptions, "step_minutes">,
): Promise<SlotResult> {
  const b: any = await Business.findById(String(service.business_id)).select("booking_rules").lean().catch(() => null);
  const step = b?.booking_rules?.slot_interval_minutes;
  const result = await computeAvailableSlotsForService(service, {
    ...opts,
    step_minutes: typeof step === "number" ? step : SLOT_STEP_MINUTES,
  });
  const now = Date.now();
  const available_slots = result.available_slots.filter((s) => new Date(s).getTime() > now);
  if (!result.slot_remaining) return { available_slots };
  const keep = new Set(available_slots);
  return {
    available_slots,
    slot_remaining: Object.fromEntries(Object.entries(result.slot_remaining).filter(([k]) => keep.has(k))),
  };
}
