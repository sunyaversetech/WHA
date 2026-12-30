// app/api/bookings/route.ts
import { ZodError } from "zod";
import mongoose from "mongoose";
import { connectToDb } from "@/lib/db";
import { NextResponse } from "next/server";
import { Service } from "@/server/models/Service.model";
import Booking from "@/server/models/Booking.model";
import { BookingLock } from "@/server/models/BookingLock.model";
import { bookingCaller } from "@/server/lib/bookingCaller";
import { priceBooking } from "@/server/lib/bookingPricing";
import { afterPaidBooking, expireCheckout, mustPayInApp, verifyCheckout } from "@/server/lib/bookingMoney";
import BookingCheckout from "@/server/models/BookingCheckout.model";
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

  // Paid in the app (POST /api/mobile/v1/bookings/checkout): the payment
  // must have gone through first. The website never sends a checkout.
  let paid: Awaited<ReturnType<typeof verifyCheckout>> | null = null;
  if (validated_data.checkout_id != null) {
    paid = await verifyCheckout(validated_data.checkout_id, user_id, validated_data.lock_id);
    if (!paid.ok) {
      return NextResponse.json({ success: false, code: paid.code, message: paid.message }, { status: paid.status });
    }
  } else if (caller.viaBearer && mongoose.isValidObjectId(validated_data.service_id)) {
    const svc = await Service.findById(validated_data.service_id).select("payment_mode").lean();
    if (svc && mustPayInApp(svc)) {
      return NextResponse.json(
        { success: false, code: "PAYMENT_REQUIRED", message: "Pay for this booking first (checkout)" },
        { status: 402 },
      );
    }
  }
  const payment = paid?.ok ? paid : null;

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
      // The website widget books its own business only.
      if (caller.embed && String(service.business_id) !== caller.embed.business_id) throw new Error("SERVICE_NOT_FOUND");

      // Length, price and team member (shared with the app's checkout).
      const { requested_quantity, duration, total_price, employee_id, end_date } = await priceBooking(
        service,
        lock,
        validated_data,
        start_date,
        db_session,
      );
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
            payment_status: payment ? payment.payment_status : "pending",
            ...(payment
              ? { payment_intent_id: payment.checkout.payment_intent_id, payment: payment.payment }
              : {}),
            idempotency_key: validated_data.idempotency_key ?? null,
            // Booked through the widget on the business's own website. The
            // domain is kept only when it is on the business's list.
            ...(caller.embed
              ? {
                  source: "embed",
                  metadata: {
                    booking_source: "embed",
                    ...(caller.embed.domain ? { embed_domain: caller.embed.domain } : {}),
                  },
                }
              : {}),
          },
        ],
        { session: db_session },
      );

      if (payment) {
        const used = await BookingCheckout.updateOne(
          { _id: payment.checkout._id, status: "open" },
          { $set: { status: "used", booking_id: new_booking._id } },
          { session: db_session },
        );
        if (!used.modifiedCount) throw new Error("CHECKOUT_CLOSED: This checkout has ended. Start again.");
      }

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

    // The deal code, points spent and points earned (never throws).
    if (payment) await afterPaidBooking(new_booking.toObject ? new_booking.toObject() : new_booking, payment.checkout);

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
    // Paid but not booked: give the money and points back now (never throws).
    if (payment) await expireCheckout(payment.checkout, "booking_failed");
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
