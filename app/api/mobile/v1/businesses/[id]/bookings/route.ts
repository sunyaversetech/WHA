import { NextRequest } from "next/server";
import mongoose from "mongoose";
import { connectToDb } from "@/lib/db";
import Booking from "@/server/models/Booking.model";
import { Service } from "@/server/models/Service.model";
import { mobileOk, mobileError } from "@/server/lib/mobileResponse";
import { requireMember } from "@/server/lib/mobileBusinessAuth";
import { bizBookingItem, bizLookups, businessTz, listBusinessBookings } from "@/server/lib/bizBookings";
import { timeIsFree } from "@/server/lib/slotConflicts";
import { notifyBookingMade } from "@/server/lib/bookingNotices";
import { localDate } from "@/server/lib/feedTime";

type Props = { params: Promise<{ id: string }> };

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_DAYS = 14;

/**
 * GET ?from=YYYY-MM-DD&days=1..14&employee_id= — the calendar: bookings in
 * the range (business time zone), a count per day, and open requests. Any member.
 */
export async function GET(req: NextRequest, { params }: Props) {
  try {
    await connectToDb();
    const { id } = await params;
    const access = await requireMember(req, id);
    if (!access.ok) return access.response;
    const url = new URL(req.url);
    const tz = businessTz(access.business);
    const from = url.searchParams.get("from") ?? localDate(new Date(), tz);
    if (!DATE.test(from) || Number.isNaN(Date.parse(from))) return mobileError("from must be YYYY-MM-DD", 400, { field: "from" }, "VALIDATION_ERROR");
    const days = Number(url.searchParams.get("days") ?? 7);
    if (!Number.isInteger(days) || days < 1 || days > MAX_DAYS) {
      return mobileError(`days must be 1 to ${MAX_DAYS}`, 400, { field: "days" }, "VALIDATION_ERROR");
    }
    const employeeId = url.searchParams.get("employee_id");
    if (employeeId && !mongoose.isValidObjectId(employeeId)) {
      return mobileError("employee_id is not valid", 400, { field: "employee_id" }, "VALIDATION_ERROR");
    }
    return mobileOk(await listBusinessBookings(access.business, from, days, employeeId));
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}

const bad = (field: string, message: string) => mobileError(message, 400, { field }, "VALIDATION_ERROR");

/**
 * Add a walk-in or phone booking: { service_id, start_time ("now" or ISO),
 * employee_id?, client: { customer_id } | { name, phone?, email? }, note?,
 * source?: "walk_in" | "phone" }. Any member. Opening hours and notice rules
 * don't apply; the time must be free. A "now" walk-in starts checked in.
 */
export async function POST(req: NextRequest, { params }: Props) {
  try {
    await connectToDb();
    const { id } = await params;
    const access = await requireMember(req, id);
    if (!access.ok) return access.response;
    const businessId = String(access.business._id);
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") return bad("body", "Send a JSON body");

    if (typeof body.service_id !== "string" || !mongoose.isValidObjectId(body.service_id)) return bad("service_id", "service_id is required");
    const service: any = await Service.findOne({ _id: body.service_id, business_id: businessId }).lean();
    if (!service) return mobileError("Service not found", 404, { field: "service_id" }, "SERVICE_NOT_FOUND");
    if (!service.is_active) return mobileError("This service is switched off", 409, { field: "service_id" }, "SERVICE_UNAVAILABLE");

    const now = new Date();
    const isNow = body.start_time === "now";
    const start = isNow ? new Date(Math.floor(now.getTime() / 60_000) * 60_000) : new Date(typeof body.start_time === "string" ? body.start_time : NaN);
    if (Number.isNaN(start.getTime())) return bad("start_time", 'start_time must be "now" or a date and time');
    if (start.getTime() < now.getTime() - 12 * 3_600_000) return bad("start_time", "start_time can't be more than 12 hours ago");
    if (start.getTime() > now.getTime() + 366 * 86_400_000) return bad("start_time", "start_time is too far ahead");

    if (body.employee_id != null && (typeof body.employee_id !== "string" || !mongoose.isValidObjectId(body.employee_id))) {
      return bad("employee_id", "employee_id is not valid");
    }
    const source = body.source ?? (isNow ? "walk_in" : "phone");
    if (source !== "walk_in" && source !== "phone") return bad("source", 'source must be "walk_in" or "phone"');
    const note = body.note == null ? null : typeof body.note === "string" ? body.note.trim().slice(0, 500) : undefined;
    if (note === undefined) return bad("note", "note must be text");

    // The client: one of the business's customers, or a name for someone without an account.
    const c = body.client;
    if (!c || typeof c !== "object") return bad("client", "client is required");
    let userId: mongoose.Types.ObjectId;
    let client: { name: string; phone?: string; email?: string } | undefined;
    if (c.customer_id != null) {
      if (typeof c.customer_id !== "string" || !mongoose.isValidObjectId(c.customer_id)) return bad("client.customer_id", "customer_id is not valid");
      const known = await Booking.exists({ business_id: businessId, user_id: c.customer_id });
      if (!known) return mobileError("Only your existing customers can be picked", 404, { field: "client.customer_id" }, "CUSTOMER_NOT_FOUND");
      userId = new mongoose.Types.ObjectId(c.customer_id);
    } else {
      const name = typeof c.name === "string" ? c.name.trim() : "";
      if (!name || name.length > 80) return bad("client.name", "client.name is required (up to 80 characters)");
      const phone = typeof c.phone === "string" ? c.phone.trim() : "";
      if (phone.length > 30) return bad("client.phone", "client.phone is too long");
      const email = typeof c.email === "string" ? c.email.trim().toLowerCase() : "";
      if (email && (email.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) return bad("client.email", "client.email is not valid");
      client = { name, ...(phone ? { phone } : {}), ...(email ? { email } : {}) };
      // Matches no account, so the booking shows in nobody's own bookings.
      userId = new mongoose.Types.ObjectId();
    }

    const minutes = Number(service.base_duration) || 30;
    const end = new Date(start.getTime() + minutes * 60_000);
    const free = await timeIsFree({ service, start, end, employee_id: body.employee_id ?? null });
    if (!free.ok) return mobileError(free.message, 409, null, free.code);

    const created = await Booking.create({
      business_id: businessId,
      user_id: userId,
      service_id: service._id,
      employee_id: free.employee_id,
      start_time: start,
      end_time: end,
      duration: minutes,
      total_price: Number(service.base_price) || 0,
      currency: "AUD",
      payment_status: "pending",
      status: isNow ? "arrived" : "confirmed",
      notes: note || undefined,
      source,
      client,
    });
    if (!client) await notifyBookingMade(String(created._id));
    const doc = created.toObject();
    return mobileOk({ booking: bizBookingItem(doc, await bizLookups([doc]), businessTz(access.business)) }, null, 201);
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}
