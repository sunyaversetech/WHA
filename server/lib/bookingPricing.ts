import type { ClientSession } from "mongoose";
import { Employee } from "@/server/models/Employee.model";

// A booking's length, price and team member, from the service, the hold and
// what was asked for. Shared by POST /api/bookings and the app's checkout so
// the price paid is the price booked. (Moved out of app/api/bookings/route.ts
// unchanged.)

export type PricedBooking = {
  requested_quantity: number;
  duration: number;
  total_price: number;
  employee_id: string | null;
  end_date: Date;
};

export async function priceBooking(
  service: any,
  lock: any,
  data: { service_id: string; items?: any[]; employee_id?: string | null },
  start_date: Date,
  session?: ClientSession,
): Promise<PricedBooking> {
  // Extract raw item config parameters out of nested items payload
  const item_context = data.items?.find((i: any) => i.service_id === data.service_id);

  const requested_quantity =
    service.service_type === "resource_based" || !service.assigned_employees || service.assigned_employees.length === 0
      ? Number(item_context?.quantity || lock.inventory_quantity || 1)
      : 0;

  const requested_multiplier = Number(item_context?.multiplier || 1);
  const is_not_fixed = service.duration_type === "not_fixed";

  let duration = service.base_duration * requested_multiplier;
  let total_price = service.base_price * (requested_quantity || 1) * requested_multiplier;
  let employee_id: string | null = null;

  // EMPLOYEE MODEL VS INVENTORY MODEL
  if (service.service_type === "employee_based" && service.assigned_employees?.length > 0) {
    employee_id =
      lock.employee_id?.toString() ||
      data.employee_id ||
      (service.allow_multiple_bookings ? service.assigned_employees[0]?.toString() : null);
    if (!employee_id) throw new Error("EMPLOYEE_INVALID");

    const query = Employee.findById(employee_id);
    const employee: any = session ? await query.session(session) : await query;
    if (employee) {
      const override = employee.service_overrides?.find((o: any) => o.service_id.toString() === service._id.toString());
      if (override) {
        // A custom duration override doesn't apply to a not_fixed
        // service - there's no fixed length to override.
        if (override.custom_duration && !is_not_fixed) duration = override.custom_duration * requested_multiplier;
        if (override.custom_price) total_price = override.custom_price * requested_multiplier;
      }
    }
  }

  // "not_fixed" services were locked through the end of the day (see
  // app/api/bookings/lock/route.ts) - reuse that same end_time here
  // rather than re-deriving it, so the lock and the booking it confirms
  // can never disagree on how long the booking actually blocks for.
  const end_date = is_not_fixed ? new Date(lock.end_time) : new Date(start_date.getTime() + duration * 60_000);
  duration = Math.round((end_date.getTime() - start_date.getTime()) / 60_000);
  return { requested_quantity, duration, total_price, employee_id, end_date };
}
