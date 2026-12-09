import { connectToDb } from "@/lib/db";
import { Employee } from "@/server/models/Employee.model";
import { Service } from "@/server/models/Service.model";
import { NextResponse } from "next/server";
import { requireBusinessUser } from "@/server/lib/businessAuth";
import { paymentSettingsFrom } from "@/server/lib/bookingMoney";

export async function POST(request: Request) {
  try {
    await connectToDb();

    const auth = await requireBusinessUser(request);
    if (!auth.user) return auth.response;

    const business_id = auth.user.id;
    const body = await request.json();

    const {
      name,
      category,
      category_id,
      price_type,
      base_price,
      duration_type,
      base_duration,
      buffer_time,
      assigned_employees,
      description,
      require_employee_selection,
      is_active,
      service_type,
      allow_multiple_bookings,
      max_bookings_per_slot,
      is_one_time_booking,
      availability_type,
      availability_schedule,
      max_concurrent_bookings,
      group_schedule,
      waitlist_enabled,
      min_notice_hours,
      advance_booking_days,
      cancellation_policy,
      is_refundable,
    } = body;

    const cleanName = name?.trim();

    // How customers pay in the app (only the app sends these).
    const pay = paymentSettingsFrom(body);
    if (!pay.ok) {
      return NextResponse.json({ success: false, error: pay.error }, { status: 400 });
    }

    const new_service = await Service.create({
      business_id,
      name: cleanName,
      category: category ?? "",
      category_id: category_id ?? null,
      price_type: price_type ?? "Fixed",
      base_price,
      duration_type: duration_type === "not_fixed" ? "not_fixed" : "fixed",
      base_duration,
      buffer_time: buffer_time ?? 0,
      description,
      is_active: is_active !== undefined ? is_active : true,
      service_type: service_type ?? "employee_based",
      // employee-based
      assigned_employees: assigned_employees || [],
      require_employee_selection: require_employee_selection || false,
      allow_multiple_bookings: allow_multiple_bookings || false,
      max_bookings_per_slot: max_bookings_per_slot || 1,
      is_one_time_booking: is_one_time_booking || false,
      // resource-based
      availability_type: availability_type ?? "always",
      availability_schedule: availability_schedule ?? [],
      max_concurrent_bookings: max_concurrent_bookings ?? 1,
      // group session
      group_schedule: group_schedule ?? [],
      waitlist_enabled: waitlist_enabled ?? false,
      // settings
      min_notice_hours: min_notice_hours ?? 0,
      advance_booking_days: advance_booking_days ?? 30,
      cancellation_policy: cancellation_policy ?? "anytime",
      is_refundable: is_refundable !== undefined ? is_refundable : true,
      ...pay.set,
    });

    if (assigned_employees?.length > 0) {
      await Employee.updateMany(
        { _id: { $in: assigned_employees } },
        { $push: { service_overrides: { service_id: new_service._id } } },
      );
    }

    return NextResponse.json(
      { success: true, data: new_service },
      { status: 201 },
    );
  } catch (error: any) {
    // Catch MongoDB E11000 Duplicate Key Error
    if (error.code === 11000) {
      return NextResponse.json(
        {
          success: false,
          error: "A service with this name already exists for your business.",
        },
        { status: 400 },
      );
    }

    return NextResponse.json(
      { success: false, error: error.message },
      { status: 500 },
    );
  }
}

export async function GET(request: Request) {
  try {
    await connectToDb();
    const auth = await requireBusinessUser(request);
    if (!auth.user) return auth.response;
    const services = await Service.find({
      business_id: auth.user.id,
    })
      .populate("assigned_employees")
      .lean();

    return NextResponse.json(
      { success: true, data: services },
      { status: 200 },
    );
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message },
      { status: 500 },
    );
  }
}
