import mongoose from "mongoose";
import Booking from "@/server/models/Booking.model";
import { BookingLock } from "@/server/models/BookingLock.model";
import { EmployeeTimeOff } from "@/server/models/EmployeeTimeOff.model";
import { DEAD_BOOKING_STATUSES } from "./availableSlots";

// Whether a time is free for a service, for times a business picks itself
// (walk-ins, moving a booking). Unlike the customer's slot list it ignores
// opening hours and notice rules: only other bookings, holds and blocked time
// count. The booking being moved doesn't count against itself.

const MIN = 60_000;

const isEmployeeBased = (service: any) =>
  service?.service_type === "employee_based" && Array.isArray(service.assigned_employees) && service.assigned_employees.length > 0;

async function employeeFree(employeeId: string, start: Date, end: Date, buffer: number, exclude: unknown[]) {
  const blockedEnd = new Date(end.getTime() + buffer * MIN);
  const [bookings, locks, off] = await Promise.all([
    Booking.find({
      _id: { $nin: exclude },
      employee_id: employeeId,
      status: { $nin: DEAD_BOOKING_STATUSES },
      start_time: { $lt: blockedEnd },
      end_time: { $gt: new Date(start.getTime() - 24 * 60 * MIN) },
    })
      .populate("service_id", "buffer_time")
      .lean<any[]>(),
    BookingLock.countDocuments({ employee_id: employeeId, expires_at: { $gt: new Date() }, start_time: { $lt: blockedEnd }, end_time: { $gt: start } }),
    EmployeeTimeOff.countDocuments({ employee_id: employeeId, start_time: { $lt: end }, end_time: { $gt: start } }),
  ]);
  if (locks || off) return false;
  return !bookings.some((b) => {
    const theirEnd = new Date(new Date(b.end_time).getTime() + ((b.service_id as any)?.buffer_time || 0) * MIN);
    return start < theirEnd && blockedEnd > new Date(b.start_time);
  });
}

export type FreeCheck = { ok: true; employee_id: string | null } | { ok: false; code: "TIME_TAKEN" | "MEMBER_NOT_ON_SERVICE"; message: string };

export async function timeIsFree(opts: {
  service: any;
  start: Date;
  end: Date;
  employee_id?: string | null;
  exclude_booking_id?: unknown;
  quantity?: number;
}): Promise<FreeCheck> {
  const { service, start, end } = opts;
  const exclude = opts.exclude_booking_id ? [new mongoose.Types.ObjectId(String(opts.exclude_booking_id))] : [];
  const buffer = service.buffer_time || 0;

  if (isEmployeeBased(service)) {
    const assigned = service.assigned_employees.map(String);
    if (opts.employee_id && !assigned.includes(String(opts.employee_id))) {
      return { ok: false, code: "MEMBER_NOT_ON_SERVICE", message: "That team member doesn't do this service" };
    }
    for (const id of opts.employee_id ? [String(opts.employee_id)] : assigned) {
      if (await employeeFree(id, start, end, buffer, exclude)) return { ok: true, employee_id: id };
    }
    return {
      ok: false,
      code: "TIME_TAKEN",
      message: opts.employee_id ? "That team member is busy at this time" : "Everyone who does this service is busy at this time",
    };
  }

  // A room, table or other resource: count what overlaps against its capacity.
  const capacity = Number(service.max_concurrent_bookings) || 1;
  const want = opts.quantity || 1;
  const blockedEnd = new Date(end.getTime() + buffer * MIN);
  const [bookings, locks] = await Promise.all([
    Booking.find({
      _id: { $nin: exclude },
      service_id: service._id,
      status: { $nin: DEAD_BOOKING_STATUSES },
      start_time: { $lt: blockedEnd },
      end_time: { $gt: new Date(start.getTime() - 24 * 60 * MIN) },
    }).lean<any[]>(),
    BookingLock.find({ service_id: service._id, expires_at: { $gt: new Date() }, start_time: { $lt: blockedEnd }, end_time: { $gt: start } }).lean<any[]>(),
  ]);
  const spans = [
    ...bookings.map((b) => ({ s: new Date(b.start_time).getTime(), e: new Date(b.end_time).getTime() + buffer * MIN, q: b.inventory_quantity || 1 })),
    ...locks.map((l) => ({ s: new Date(l.start_time).getTime(), e: new Date(l.end_time).getTime() + buffer * MIN, q: l.inventory_quantity || 1 })),
  ].filter((x) => x.s < blockedEnd.getTime() && x.e > start.getTime());
  const points = [start.getTime(), ...spans.map((x) => x.s).filter((s) => s > start.getTime())];
  const peak = Math.max(0, ...points.map((t) => spans.filter((x) => x.s <= t && t < x.e).reduce((n, x) => n + x.q, 0)));
  if (peak + want > capacity) return { ok: false, code: "TIME_TAKEN", message: "This time is fully booked" };
  return { ok: true, employee_id: null };
}
