import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { connectToDb } from "@/lib/db";
import { Service } from "@/server/models/Service.model";
import { embedCaller } from "@/server/lib/bookingCaller";
import { stripeConfigured } from "@/server/lib/stripeClient";
import { startCheckout } from "@/server/lib/bookingMoney";

const refuse = (status: number, code: string, message: string, field?: string) =>
  NextResponse.json({ success: false, code, message, ...(field ? { field } : {}) }, { status });

/**
 * The website widget's payment step, for a time held with POST
 * /api/bookings/lock: { lock_id, service_id, start_time, items?, employee_id?,
 * method: "card" | "venue" }. The same pricing as the app's checkout
 * (startCheckout), with three differences: cards only, so the customer never
 * leaves the widget; no reward points or deal codes, because a guest hasn't
 * proved the account is theirs; and the payment is labelled as coming from
 * the widget. Then book with POST /api/bookings { ..., checkout_id }.
 */
export async function POST(req: Request) {
  try {
    const guest = await embedCaller(req);
    if (!guest.ok) return guest.response;
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") return refuse(400, "INVALID_BODY", "Send a JSON body");
    for (const f of ["lock_id", "service_id"]) {
      if (typeof body[f] !== "string" || !mongoose.isValidObjectId(body[f])) return refuse(400, "VALIDATION_ERROR", `${f} is required`, f);
    }
    if (typeof body.start_time !== "string" || Number.isNaN(Date.parse(body.start_time))) {
      return refuse(400, "VALIDATION_ERROR", "start_time is required", "start_time");
    }
    if (body.method !== "card" && body.method !== "venue") return refuse(400, "VALIDATION_ERROR", 'method must be "card" or "venue"', "method");
    if (body.items != null && !Array.isArray(body.items)) return refuse(400, "VALIDATION_ERROR", "items must be a list", "items");
    if (body.employee_id != null && (typeof body.employee_id !== "string" || !mongoose.isValidObjectId(body.employee_id))) {
      return refuse(400, "VALIDATION_ERROR", "employee_id is not valid", "employee_id");
    }
    if (body.method === "card" && !stripeConfigured()) return refuse(503, "PAYMENTS_UNAVAILABLE", "Card payments aren't available right now.");

    await connectToDb();
    const service: any = await Service.findById(body.service_id).select("business_id").lean();
    if (!service || String(service.business_id) !== guest.embed.business_id) {
      return refuse(404, "SERVICE_NOT_FOUND", "Service not found", "service_id");
    }

    const res = await startCheckout(
      { id: guest.user.id, email: guest.user.email, name: guest.user.name },
      {
        lock_id: body.lock_id,
        service_id: body.service_id,
        start_time: body.start_time,
        items: body.items,
        employee_id: body.employee_id ?? null,
        method: body.method,
        use_points: false,
        promo_code: null,
        card_only: true,
        metadata: {
          booking_source: "embed",
          ...(guest.embed.domain ? { embed_domain: guest.embed.domain } : {}),
        },
      },
    );
    if (!res.ok) return refuse(res.status, res.code, res.message, res.field);
    const { ok: _ok, ...data } = res;
    // Only what the widget's card form needs: no customer keys.
    const payment = data.payment ? { client_secret: data.payment.client_secret } : null;
    return NextResponse.json({ success: true, ...data, payment }, { status: data.checkout ? 201 : 200 });
  } catch (error: any) {
    if (error?.message === "EMPLOYEE_INVALID") return refuse(400, "EMPLOYEE_INVALID", "Pick a team member", "employee_id");
    return refuse(500, "INTERNAL_ERROR", error?.message || "Something went wrong");
  }
}
