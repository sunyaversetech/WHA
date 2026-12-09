// app/api/bookings/route.ts
import { ZodError } from "zod";
import mongoose from "mongoose";
import { connectToDb } from "@/lib/db";
import { NextResponse } from "next/server";
import { Service } from "@/server/models/Service.model";
import { Employee } from "@/server/models/Employee.model";
import Booking from "@/server/models/Booking.model";
import { BookingLock } from "@/server/models/BookingLock.model";
import { bookingCaller } from "@/server/lib/bookingCaller";
import { notifyBookingMade, notifyRequestByEmail } from "@/server/lib/bookingNotices";
import { requireBusinessUser } from "@/server/lib/businessAuth";
import logger from "@/lib/logger";
import type { PushMessage } from "@/server/lib/push";
import { pushToBusinessTeam } from "@/server/lib/businessNotify";
import { sendServiceBookingEmails } from "@/lib/mail";
import User from "@/server/models/Auth.model";
import Business from "@/server/models/Business.model";
import Notification from "@/server/models/Notification.model";

function toClientError(error: unknown): { message: string; code: string } {
  if (error instanceof ZodError) {
    return {
      code: "VALIDATION_ERROR",
      message: error.issues
        .map((e) => `${e.path.join(".")}: ${e.message}`)
        .join("; "),
    };
  }
  if (error instanceof Error) {
    return { code: "BOOKING_FAILED", message: error.message };
  }
  return { code: "UNKNOWN_ERROR", message: "An unexpected error occurred" };
}

export async function POST(request: Request) {
  // The website's session, or the app's bearer token.
  const caller = await bookingCaller(request);
  if (!caller.ok) return caller.response;
  const user_id = caller.user_id;

  await connectToDb();

  let validated_data: any;
  try {
    const body = await request.json();
    validated_data = body;
  } catch (error) {
    return NextResponse.json(
      { success: false, ...toClientError(error) },
      { status: 422 },
    );
  }

  if (validated_data.idempotency_key) {
    const existing = await Booking.findOne({
      idempotency_key: validated_data.idempotency_key,
      user_id,
    });
    if (existing) {
      return NextResponse.json({
        success: true,
        message: existing.status === "pending" ? "Booking requested" : "Booking confirmed",
        data: existing,
      });
    }
  }

  const db_session = await mongoose.startSession();

  // Context container to pass data outside the transaction block for email delivery
  let emailContext: {
    userEmail: string;
    userName: string;
    userPhone: string;
    businessEmail: string;
    businessName: string;
    serviceName: string;
    bookingDate: string;
    bookingTime: string;
    bookingId: string;
  } | null = null;
  // Mirrors the in-app Notification; sent only once the transaction has committed.
  let businessPush: { businessId: string; message: PushMessage } | null = null;
  // A business that approves bookings gets a request (status "pending").
  let is_request = false;

  try {
    let new_booking: any;

    await db_session.withTransaction(async () => {
      const start_date = new Date(validated_data.start_time);
      start_date.setUTCMilliseconds(0);

      // 1. Validate & consume the lock
      const lock = await BookingLock.findOne({
        _id: validated_data.lock_id,
        user_id,
        service_id: validated_data.service_id,
        start_time: start_date,
        expires_at: { $gt: new Date() },
      }).session(db_session);

      if (!lock) {
        throw new Error("LOCK_INVALID: Lock not found or expired");
      }

      // 2. Fetch service server-side
      const service: any = await Service.findById(
        validated_data.service_id,
      ).session(db_session);
      if (!service) throw new Error("SERVICE_NOT_FOUND");
      if (!service.is_active) throw new Error("SERVICE_UNAVAILABLE");

      // Extract raw item config parameters out of nested items payload
      const item_context = validated_data.items?.find(
        (i: any) => i.service_id === validated_data.service_id,
      );

      const requested_quantity =
        service.service_type === "resource_based" ||
        !service.assigned_employees ||
        service.assigned_employees.length === 0
          ? Number(item_context?.quantity || lock.inventory_quantity || 1)
          : 0;

      const requested_multiplier = Number(item_context?.multiplier || 1);
      const is_not_fixed = service.duration_type === "not_fixed";

      let duration = service.base_duration * requested_multiplier;
      let total_price =
        service.base_price * (requested_quantity || 1) * requested_multiplier;
      let employee_id = null;

      // 3. BRANCH LOGIC: EMPLOYEE MODEL VS INVENTORY MODEL
      if (
        service.service_type === "employee_based" &&
        service.assigned_employees?.length > 0
      ) {
        employee_id =
          lock.employee_id?.toString() ||
          validated_data.employee_id ||
          (service.allow_multiple_bookings
            ? service.assigned_employees[0]?.toString()
            : null);
        if (!employee_id) throw new Error("EMPLOYEE_INVALID");

        const employee =
          await Employee.findById(employee_id).session(db_session);
        if (employee) {
          const override = employee.service_overrides?.find(
            (o: any) => o.service_id.toString() === service._id.toString(),
          );
          if (override) {
            // A custom duration override doesn't apply to a not_fixed
            // service - there's no fixed length to override.
            if (override.custom_duration && !is_not_fixed)
              duration = override.custom_duration * requested_multiplier;
            if (override.custom_price)
              total_price = override.custom_price * requested_multiplier;
          }
        }
      }

      // "not_fixed" services were locked through the end of the day (see
      // app/api/bookings/lock/route.ts) - reuse that same end_time here
      // rather than re-deriving it, so the lock and the booking it confirms
      // can never disagree on how long the booking actually blocks for.
      const end_date = is_not_fixed
        ? new Date(lock.end_time)
        : new Date(start_date.getTime() + duration * 60_000);
      duration = Math.round((end_date.getTime() - start_date.getTime()) / 60_000);
      const candidate_buffer = service.buffer_time || 0;
      const candidate_blocked_end = new Date(
        end_date.getTime() + candidate_buffer * 60_000,
      );

      // 4. CONCURRENCY CONTROLS
      if (service.allow_multiple_bookings && employee_id) {
        const max_capacity = Number(service.max_bookings_per_slot) || 1;

        const [slot_bookings, slot_locks] = await Promise.all([
          Booking.find({
            service_id: service._id,
            status: { $nin: ["cancelled", "no_show", "refunded"] },
            start_time: start_date,
          }).session(db_session),
          BookingLock.find({
            _id: { $ne: lock._id },
            service_id: service._id,
            expires_at: { $gt: new Date() },
            start_time: start_date,
          }).session(db_session),
        ]);

        const occupied = slot_bookings.length + slot_locks.length;
        if (occupied >= max_capacity)
          throw new Error("SLOT_TAKEN: This slot is fully booked");
      } else if (employee_id) {
        const potential_overlaps = await Booking.find({
          employee_id,
          status: { $nin: ["cancelled", "no_show", "refunded"] },
          start_time: { $lt: candidate_blocked_end },
          end_time: { $gt: start_date },
        })
          .populate("service_id")
          .session(db_session);

        const overlap = potential_overlaps.find((b) => {
          const buffer = (b.service_id as any)?.buffer_time || 0;
          const blocked_end = new Date(b.end_time.getTime() + buffer * 60_000);
          return (
            start_date < blocked_end && candidate_blocked_end > b.start_time
          );
        });

        if (overlap) throw new Error("SLOT_TAKEN: Employee is fully booked");
      } else {
        const max_inventory = Number(service.max_concurrent_bookings) || 0;

        const active_bookings = await Booking.find({
          service_id: service._id,
          status: { $nin: ["cancelled", "no_show", "refunded"] },
          start_time: { $lt: candidate_blocked_end },
          end_time: { $gt: start_date },
        })
          .populate("service_id")
          .session(db_session);

        const active_locks = await BookingLock.find({
          _id: { $ne: lock._id },
          service_id: service._id,
          expires_at: { $gt: new Date() },
          start_time: { $lt: candidate_blocked_end },
          end_time: { $gt: start_date },
        }).session(db_session);

        let peak_allocated_quantity = 0;
        const check_points = Array.from(
          new Set([
            start_date.getTime(),
            ...active_bookings.map((b) => b.start_time.getTime()),
            ...active_locks.map((l) => l.start_time.getTime()),
          ]),
        ).sort((a, b) => a - b);

        for (const time_ms of check_points) {
          const target_time = new Date(time_ms);

          const booked_at_spot = active_bookings.reduce((sum, b) => {
            const b_buffer = (b.service_id as any)?.buffer_time || 0;
            const b_blocked_end = new Date(
              b.end_time.getTime() + b_buffer * 60_000,
            );
            if (target_time >= b.start_time && target_time < b_blocked_end) {
              return sum + (b.inventory_quantity || 1);
            }
            return sum;
          }, 0);

          const locked_at_spot = active_locks.reduce((sum, l) => {
            const l_blocked_end = new Date(
              l.end_time.getTime() + candidate_buffer * 60_000,
            );
            if (target_time >= l.start_time && target_time < l_blocked_end) {
              return sum + (l.inventory_quantity || 1);
            }
            return sum;
          }, 0);

          const total_at_spot = booked_at_spot + locked_at_spot;
          if (total_at_spot > peak_allocated_quantity) {
            peak_allocated_quantity = total_at_spot;
          }
        }

        const remaining_stock = max_inventory - peak_allocated_quantity;
        if (requested_quantity > remaining_stock) {
          throw new Error(
            `OUT_OF_STOCK: Only ${remaining_stock} item(s) left for this slot.`,
          );
        }
      }

      const rules: any = await Business.findById(service.business_id)
        .select("booking_rules.auto_confirm")
        .session(db_session)
        .lean();
      is_request = rules?.booking_rules?.auto_confirm === false;

      // 5. Build dynamic storage payload safely
      [new_booking] = await Booking.create(
        [
          {
            business_id: service.business_id,
            service_id: validated_data.service_id,
            employee_id: employee_id || null,
            inventory_quantity: requested_quantity || null,
            user_id,
            start_time: start_date,
            end_time: end_date,
            duration,
            total_price,
            status: is_request ? "pending" : "confirmed",
            is_request,
            payment_status: "pending",
            idempotency_key: validated_data.idempotency_key ?? null,
          },
        ],
        { session: db_session },
      );

      await BookingLock.findByIdAndDelete(validated_data.lock_id, {
        session: db_session,
      });

      if (service.is_one_time_booking) {
        const capacity = service.allow_multiple_bookings
          ? Number(service.max_bookings_per_slot) || 1
          : 1;

        const active_booking_count = await Booking.countDocuments({
          service_id: service._id,
          status: { $nin: ["cancelled", "no_show", "refunded"] },
        }).session(db_session);

        if (active_booking_count >= capacity) {
          await Service.findByIdAndUpdate(
            service._id,
            { is_active: false },
            { session: db_session },
          );
        }
      }

      const [user, business] = await Promise.all([
        User.findById(user_id).session(db_session),
        Business.findById(service.business_id).session(db_session),
      ]);

      console.log(user);

      if (user && business) {
        emailContext = {
          userEmail: user.email,
          userName: user.name || "Valued Customer",
          userPhone: user.phone || "N/A",
          businessEmail: business.email,
          businessName:
            business.business_name || business.name || "Service Provider",
          serviceName: service.title || service.name || "Booked Service",
          bookingDate: start_date.toLocaleDateString("en-AU", {
            dateStyle: "full",
          }),
          bookingTime: start_date.toLocaleTimeString("en-AU", {
            timeStyle: "short",
          }),
          bookingId: new_booking._id.toString(),
        };
      }

      const notice = {
        title: is_request ? "New booking request" : "New appointment",
        body: `${user?.name || "A customer"} ${is_request ? "asked to book" : "booked"} ${service.title || service.name || "a service"} for ${start_date.toLocaleDateString("en-AU", { dateStyle: "medium" })}`,
      };
      await Notification.create(
        [
          {
            business_id: service.business_id,
            type: "appointment",
            title: notice.title,
            body: notice.body,
            related_id: new_booking._id,
          },
        ],
        { session: db_session },
      );
      businessPush = {
        businessId: String(service.business_id),
        message: {
          ...notice,
          data: { type: "appointment", related_id: String(new_booking._id) },
        },
      };
    });
    console.log(emailContext);
    logger.info({ booking_id: new_booking._id, user_id }, "Booking created");

    // Assigned inside the transaction callback, which TS can't see — re-type it.
    const push = businessPush as { businessId: string; message: PushMessage } | null;
    if (push) {
      // Best effort, never throws. Reaches the business's owners and admins.
      await pushToBusinessTeam(push.businessId, push.message);
    }

    // The customer's inbox and phone (never throws).
    await notifyBookingMade(String(new_booking._id));

    if (emailContext && is_request) {
      // A request isn't confirmed yet: plain "request sent" emails instead.
      await notifyRequestByEmail(emailContext);
    } else if (emailContext) {
      try {
        await sendServiceBookingEmails(emailContext);
      } catch (err) {
        logger.error(
          { err, booking_id: new_booking._id },
          "Failed sending booking confirmation emails",
        );
      }
    }

    return NextResponse.json(
      { success: true, message: is_request ? "Booking requested" : "Booking confirmed", data: new_booking },
      { status: 201 },
    );
  } catch (error: unknown) {
    logger.error({ error, user_id }, "Booking creation failed");
    const { code, message } = toClientError(error);

    const status =
      code?.includes("OUT_OF_STOCK") || code?.includes("SLOT_TAKEN")
        ? 409
        : 400;
    return NextResponse.json({ success: false, code, message }, { status });
  } finally {
    await db_session.endSession();
  }
}
export async function GET(request: Request) {
  const auth = await requireBusinessUser(request, {
    messageKey: "message",
    webUnauthorized: { success: false, code: "UNAUTHORIZED", message: "You must be logged in" },
  });
  if (!auth.user) return auth.response;
  const user_id = auth.user.id;

  await connectToDb();

  try {
    const bookings = await Booking.find({ business_id: user_id })
      .populate("service_id")
      .populate("employee_id")
      .sort({ start_time: -1 })
      .lean();

    return NextResponse.json({
      success: true,
      data: bookings,
    });
  } catch (error: any) {
    logger.error({ error, user_id }, "Failed to fetch bookings");
    return NextResponse.json(
      {
        success: false,
        code: "FETCH_FAILED",
        message: error.message || "Unable to fetch bookings",
      },
      { status: 500 },
    );
  }
}
