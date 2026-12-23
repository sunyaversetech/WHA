import { NextRequest } from "next/server";
import mongoose from "mongoose";
import { connectToDb } from "@/lib/db";
import { Service } from "@/server/models/Service.model";
import Business from "@/server/models/Business.model";
import SlotWaitlist from "@/server/models/SlotWaitlist.model";
import { mobileOk, mobileError } from "@/server/lib/mobileResponse";
import { requireSignedIn } from "@/server/lib/mobileBusinessAuth";
import { bookingPolicyFor } from "@/server/lib/bookingRules";
import { computeAvailableSlotsForService } from "@/server/lib/availableSlots";
import { auTimeZone, localDate } from "@/server/lib/feedTime";

type Props = { params: Promise<{ id: string }> };

const MAX_WAITING = 20;

const startOf = (raw: unknown) => {
  const d = new Date(typeof raw === "string" ? raw : NaN);
  return Number.isNaN(d.getTime()) ? null : d;
};

/**
 * Wait for a full time of a service: { start_time } (as the slot list gives
 * it). We tell the person when it frees up; it isn't held for them.
 * 409 SLOT_AVAILABLE when it can be booked now; up to 20 at once.
 */
export async function POST(req: NextRequest, { params }: Props) {
  try {
    await connectToDb();
    const signedIn = await requireSignedIn(req);
    if (!signedIn.ok) return signedIn.response;
    const { id } = await params;
    const body = await req.json().catch(() => null);
    const start = startOf(body?.start_time);
    if (!start) return mobileError("start_time is required", 400, { field: "start_time" }, "VALIDATION_ERROR");
    if (start <= new Date()) return mobileError("This time has passed", 400, { field: "start_time" }, "VALIDATION_ERROR");
    if (!mongoose.isValidObjectId(id)) return mobileError("Service not found", 404, null, "SERVICE_NOT_FOUND");
    const service: any = await Service.findById(id).lean();
    if (!service || !service.is_active) return mobileError("Service not found", 404, null, "SERVICE_NOT_FOUND");
    const gate = await bookingPolicyFor(String(service.business_id));
    if (!gate.ok) return mobileError(gate.message, 409, null, gate.code);

    const biz: any = await Business.findById(service.business_id).select("latitude longitude").lean();
    const tz = auTimeZone(biz?.latitude, biz?.longitude) ?? "Australia/Sydney";
    const slots = await computeAvailableSlotsForService(service, {
      date: localDate(start, tz),
      timezone: tz,
      business_id: String(service.business_id),
      step_minutes: gate.policy.slot_interval_minutes,
    });
    if (slots.available_slots.some((s) => Date.parse(s) === start.getTime())) {
      return mobileError("This time is free: book it now", 409, null, "SLOT_AVAILABLE");
    }
    const waiting = await SlotWaitlist.countDocuments({ user_id: signedIn.person.id, notified_at: null, start_time: { $gt: new Date() } });
    if (waiting >= MAX_WAITING) return mobileError(`You can wait for up to ${MAX_WAITING} times at once`, 409, null, "TOO_MANY_WAITLISTS");
    await SlotWaitlist.updateOne(
      { user_id: signedIn.person.id, service_id: service._id, start_time: start },
      { $set: { notified_at: null, business_id: String(service.business_id) }, $setOnInsert: { created_at: new Date() } },
      { upsert: true },
    );
    return mobileOk({ waitlist: { service_id: String(service._id), start_time: start.toISOString(), on: true } });
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}

/** Stop waiting: ?start_time=. */
export async function DELETE(req: NextRequest, { params }: Props) {
  try {
    await connectToDb();
    const signedIn = await requireSignedIn(req);
    if (!signedIn.ok) return signedIn.response;
    const { id } = await params;
    const start = startOf(new URL(req.url).searchParams.get("start_time"));
    if (!start) return mobileError("start_time is required", 400, { field: "start_time" }, "VALIDATION_ERROR");
    if (!mongoose.isValidObjectId(id)) return mobileError("Service not found", 404, null, "SERVICE_NOT_FOUND");
    await SlotWaitlist.deleteOne({ user_id: signedIn.person.id, service_id: id, start_time: start });
    return mobileOk({ waitlist: { service_id: id, start_time: start.toISOString(), on: false } });
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}
