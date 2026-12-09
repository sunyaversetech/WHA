import { connectToDb } from "@/lib/db";
import { Employee } from "@/server/models/Employee.model";
import { Service } from "@/server/models/Service.model";
import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { requireBusinessUser } from "@/server/lib/businessAuth";
import { paymentSettingsFrom } from "@/server/lib/bookingMoney";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    await connectToDb();
    const { id } = await params;

    const auth = await requireBusinessUser(request);
    if (!auth.user) return auth.response;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json(
        { success: false, error: "Invalid Service ID" },
        { status: 400 },
      );
    }

    const service = await Service.findById(id).populate("assigned_employees");

    if (auth.user.id !== service?.business_id.toString()) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 403 },
      );
    }

    if (!service) {
      return NextResponse.json(
        { success: false, error: "Service not found" },
        { status: 404 },
      );
    }

    return NextResponse.json({ success: true, data: service }, { status: 200 });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message },
      { status: 500 },
    );
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    await connectToDb();
    const { id } = await params;

    const auth = await requireBusinessUser(request);
    if (!auth.user) return auth.response;

    const business_id = auth.user.id;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json(
        { success: false, error: "Invalid Service ID" },
        { status: 400 },
      );
    }

    const body = await request.json();
    const {
      assigned_employees,
      name,
      description,
      category,
      category_id,
      price_type,
      base_price,
      duration_type,
      base_duration,
      buffer_time,
      service_type,
      require_employee_selection,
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
      is_active,
    } = body;

    // How customers pay in the app (only the app sends these).
    const pay = paymentSettingsFrom(body);
    if (!pay.ok) {
      return NextResponse.json({ success: false, error: pay.error }, { status: 400 });
    }

    // Verify ownership
    const existing: any = await Service.findOne({
      _id: id,
      business_id,
    }).select("assigned_employees");
    if (!existing) {
      return NextResponse.json(
        { success: false, error: "Service not found" },
        { status: 404 },
      );
    }

    // Sync employee→service_override links if the employee list changed
    if (assigned_employees !== undefined) {
      const old_ids = (existing.assigned_employees as any[]).map((e) =>
        e.toString(),
      );
      const new_ids = (assigned_employees as string[]).map((e) => e.toString());
      const to_add = new_ids.filter((e) => !old_ids.includes(e));
      const to_remove = old_ids.filter((e) => !new_ids.includes(e));

      if (to_add.length > 0) {
        await Employee.updateMany(
          { _id: { $in: to_add } },
          { $addToSet: { service_overrides: { service_id: id } } },
        );
      }
      if (to_remove.length > 0) {
        await Employee.updateMany(
          { _id: { $in: to_remove } },
          { $pull: { service_overrides: { service_id: id } } },
        );
      }
    }

    const updated = await Service.findByIdAndUpdate(
      id,
      {
        $set: {
          name,
          description,
          category,
          category_id,
          price_type,
          base_price,
          duration_type:
            duration_type === "not_fixed" ? "not_fixed" : "fixed",
          base_duration,
          buffer_time,
          service_type,
          require_employee_selection,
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
          is_active,
          ...pay.set,
          ...(assigned_employees !== undefined ? { assigned_employees } : {}),
        },
      },
      { new: true, runValidators: false },
    ).populate("assigned_employees");

    return NextResponse.json({ success: true, data: updated }, { status: 200 });
  } catch (error: any) {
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

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    await connectToDb();
    const { id } = await params;

    const auth = await requireBusinessUser(request, { allowSuperAdmin: true });
    if (!auth.user) return auth.response;
    const business_id = auth.user.id;
    const is_super_admin = auth.user.category === "super-admin";

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json(
        { success: false, error: "Invalid Service ID" },
        { status: 400 },
      );
    }

    const service = await Service.findOneAndDelete(
      is_super_admin ? { _id: id } : { _id: id, business_id },
    );
    if (!service) {
      return NextResponse.json(
        { success: false, error: "Service not found" },
        { status: 404 },
      );
    }

    // Clean up employee references
    await Employee.updateMany(
      { _id: { $in: service.assigned_employees } },
      { $pull: { service_overrides: { service_id: id } } },
    );

    return NextResponse.json(
      { success: true, message: "Service deleted successfully" },
      { status: 200 },
    );
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message },
      { status: 500 },
    );
  }
}
