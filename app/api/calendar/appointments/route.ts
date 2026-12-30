import { connectToDb } from "@/lib/db";
import Booking from "@/server/models/Booking.model";
import { Service } from "@/server/models/Service.model";
import { Employee } from "@/server/models/Employee.model";
import { NextResponse } from "next/server";
import { requireBusinessUser } from "@/server/lib/businessAuth";
import mongoose from "mongoose";
import { z, ZodError } from "zod";

const schema = z.object({
  service_id: z.string().min(1),
  employee_id: z.string().nullable().optional(),
  start_time: z.string().datetime(),
  duration: z.number().int().min(1),
  customer_name: z.string().optional(),
  quantity: z.number().int().min(1).max(500).optional(),
  notes: z.string().optional(),
  total_price: z.number().min(0).optional(),
});

export async function POST(request: Request) {
  const auth = await requireBusinessUser(request, {
    webUnauthorized: { success: false, error: "Unauthorized" },
  });
  if (!auth.user) return auth.response;

  await connectToDb();

  let body: z.infer<typeof schema>;
  try {
    body = schema.parse(await request.json());
  } catch (e) {
    if (e instanceof ZodError) {
      return NextResponse.json(
        { success: false, error: e.issues.map((i) => i.message).join("; ") },
        { status: 422 },
      );
    }
    return NextResponse.json({ success: false, error: "Invalid body" }, { status: 400 });
  }

  // The service and the team member must be this business's own.
  const service = await Service.findById(body.service_id).lean();
  if (!service || String((service as any).business_id) !== String(auth.user.id)) {
    return NextResponse.json({ success: false, error: "Service not found" }, { status: 404 });
  }

  if (body.employee_id) {
    const emp = await Employee.findById(body.employee_id).lean();
    if (!emp || String((emp as any).business_id) !== String(auth.user.id)) {
      return NextResponse.json({ success: false, error: "Employee not found" }, { status: 404 });
    }
  }

  const start = new Date(body.start_time);
  // "not_fixed" services have no set end time - block the rest of the
  // (UTC) calendar day instead of trusting the client-sent duration.
  const is_not_fixed = (service as any).duration_type === "not_fixed";
  const end = is_not_fixed
    ? new Date(
        Date.UTC(
          start.getUTCFullYear(),
          start.getUTCMonth(),
          start.getUTCDate() + 1,
        ),
      )
    : new Date(start.getTime() + body.duration * 60_000);
  const duration = Math.round((end.getTime() - start.getTime()) / 60_000);

  // A booking the business adds itself: the client has no WHA account, so
  // their name is kept on the booking and user_id is an id that matches nobody
  // (see Booking.model). It used to be the business's own id, which showed the
  // owner as the customer.
  const clientName = body.customer_name?.trim().slice(0, 80);

  const booking = await Booking.create({
    business_id: auth.user.id,
    user_id: new mongoose.Types.ObjectId(),
    source: "walk_in",
    ...(clientName ? { client: { name: clientName } } : {}),
    ...(body.quantity && body.quantity > 1 ? { inventory_quantity: body.quantity } : {}),
    service_id: body.service_id,
    employee_id: body.employee_id || null,
    start_time: start,
    end_time: end,
    duration,
    total_price: body.total_price ?? (service as any).base_price ?? 0,
    currency: "AUD",
    payment_status: "unpaid",
    status: "confirmed",
    notes: body.notes?.trim() || undefined,
  });

  return NextResponse.json({ success: true, data: booking }, { status: 201 });
}
