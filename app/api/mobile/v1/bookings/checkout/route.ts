import { NextRequest } from "next/server";
import mongoose from "mongoose";
import { connectToDb } from "@/lib/db";
import { mobileOk, mobileError } from "@/server/lib/mobileResponse";
import { requireSignedIn } from "@/server/lib/mobileBusinessAuth";
import { stripeConfigured } from "@/server/lib/stripeClient";
import { startCheckout } from "@/server/lib/bookingMoney";

const bad = (field: string, message: string) => mobileError(message, 400, { field }, "VALIDATION_ERROR");

/**
 * Pay for a held time: { lock_id, service_id, start_time, items?, employee_id?,
 * method: "card" | "venue", use_points?, promo_code? }. Prices it (deposit, deal
 * code, points) and returns what the payment sheet needs. Then book with
 * POST /api/bookings { lock_id, service_id, start_time, checkout_id }.
 * "venue" just prices it: book without a checkout_id.
 */
export async function POST(req: NextRequest) {
  try {
    await connectToDb();
    const signedIn = await requireSignedIn(req);
    if (!signedIn.ok) return signedIn.response;
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") return bad("body", "Send a JSON body");
    for (const f of ["lock_id", "service_id"]) {
      if (typeof body[f] !== "string" || !mongoose.isValidObjectId(body[f])) return bad(f, `${f} is required`);
    }
    if (typeof body.start_time !== "string" || Number.isNaN(Date.parse(body.start_time))) return bad("start_time", "start_time is required");
    if (body.method !== "card" && body.method !== "venue") return bad("method", 'method must be "card" or "venue"');
    if (body.use_points != null && typeof body.use_points !== "boolean") return bad("use_points", "use_points must be true or false");
    if (body.promo_code != null && typeof body.promo_code !== "string") return bad("promo_code", "promo_code must be text");
    if (body.items != null && !Array.isArray(body.items)) return bad("items", "items must be a list");
    if (body.employee_id != null && (typeof body.employee_id !== "string" || !mongoose.isValidObjectId(body.employee_id))) {
      return bad("employee_id", "employee_id is not valid");
    }
    if (body.method === "card" && !stripeConfigured()) return mobileError("Payments are not set up", 503, null, "PAYMENTS_UNAVAILABLE");

    const person = signedIn.person;
    const res = await startCheckout(
      { id: person.id, email: person.email, name: person.name },
      {
        lock_id: body.lock_id,
        service_id: body.service_id,
        start_time: body.start_time,
        items: body.items,
        employee_id: body.employee_id ?? null,
        method: body.method,
        use_points: body.use_points === true,
        promo_code: body.promo_code || null,
      },
    );
    if (!res.ok) return mobileError(res.message, res.status, res.field ? { field: res.field } : null, res.code);
    const { ok: _ok, ...data } = res;
    return mobileOk(data, null, res.checkout ? 201 : 200);
  } catch (error: any) {
    if (error?.message === "EMPLOYEE_INVALID") return mobileError("Pick a team member", 400, { field: "employee_id" }, "EMPLOYEE_INVALID");
    return mobileError(error.message || "Internal Server Error", 500);
  }
}
