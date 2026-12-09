import { NextRequest } from "next/server";
import { randomUUID } from "crypto";
import mongoose from "mongoose";
import { connectToDb } from "@/lib/db";
import Booking from "@/server/models/Booking.model";
import { Employee } from "@/server/models/Employee.model";
import { EmployeeTimeOff } from "@/server/models/EmployeeTimeOff.model";
import { mobileOk, mobileError } from "@/server/lib/mobileResponse";
import { OWNER_ADMIN, requireMember } from "@/server/lib/mobileBusinessAuth";
import { businessTz } from "@/server/lib/bizBookings";
import { addDays, dayStart, localDate } from "@/server/lib/feedTime";

// Blocked time: team members can't be booked while it lasts. Stored as the
// website's time off (type "Blocked"), one row per team member, so the
// website's calendar and the booking engine both respect it. Bookings
// already in the time are not cancelled.

type Props = { params: Promise<{ id: string }> };

const MAX_BLOCK_DAYS = 31;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const BLOCK_TYPE = "Blocked";

function groupBlocks(rows: any[], names: Map<string, string>) {
  const groups = new Map<string, any>();
  for (const r of rows) {
    const key = r.block_group ?? String(r._id);
    const g = groups.get(key) ?? {
      id: key,
      start_time: new Date(r.start_time).toISOString(),
      end_time: new Date(r.end_time).toISOString(),
      reason: r.reason ?? null,
      team_members: [] as { id: string; name: string | null }[],
    };
    g.team_members.push({ id: String(r.employee_id), name: names.get(String(r.employee_id)) ?? null });
    groups.set(key, g);
  }
  return [...groups.values()].sort((a, b) => Date.parse(a.start_time) - Date.parse(b.start_time));
}

/** GET ?from=YYYY-MM-DD&days=1..31 — blocks that overlap the range. Any member. */
export async function GET(req: NextRequest, { params }: Props) {
  try {
    await connectToDb();
    const { id } = await params;
    const access = await requireMember(req, id);
    if (!access.ok) return access.response;
    const url = new URL(req.url);
    const tz = businessTz(access.business);
    const from = url.searchParams.get("from") ?? localDate(new Date(), tz);
    if (!DATE.test(from)) return mobileError("from must be YYYY-MM-DD", 400, { field: "from" }, "VALIDATION_ERROR");
    const days = Number(url.searchParams.get("days") ?? 7);
    if (!Number.isInteger(days) || days < 1 || days > MAX_BLOCK_DAYS) {
      return mobileError(`days must be 1 to ${MAX_BLOCK_DAYS}`, 400, { field: "days" }, "VALIDATION_ERROR");
    }
    const rows = await EmployeeTimeOff.find({
      business_id: String(access.business._id),
      type: BLOCK_TYPE,
      start_time: { $lt: dayStart(addDays(from, days), tz) },
      end_time: { $gt: dayStart(from, tz) },
    }).lean<any[]>();
    const emps = await Employee.find({ _id: { $in: rows.map((r) => r.employee_id) } }).select("full_name").lean<any[]>();
    return mobileOk({ blocks: groupBlocks(rows, new Map(emps.map((e) => [String(e._id), e.full_name]))) });
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}

/**
 * Block time: { start_time, end_time, employee_ids? (default: the whole team), reason? }.
 * Owners and admins. Returns the block and how many bookings are already in it.
 */
export async function POST(req: NextRequest, { params }: Props) {
  try {
    await connectToDb();
    const { id } = await params;
    const access = await requireMember(req, id, { roles: OWNER_ADMIN });
    if (!access.ok) return access.response;
    const businessId = String(access.business._id);
    const body = await req.json().catch(() => null);
    const start = new Date(typeof body?.start_time === "string" ? body.start_time : NaN);
    const end = new Date(typeof body?.end_time === "string" ? body.end_time : NaN);
    if (Number.isNaN(start.getTime())) return mobileError("start_time is required", 400, { field: "start_time" }, "VALIDATION_ERROR");
    if (Number.isNaN(end.getTime()) || end <= start) return mobileError("end_time must be after start_time", 400, { field: "end_time" }, "VALIDATION_ERROR");
    if (end.getTime() - start.getTime() > MAX_BLOCK_DAYS * 86_400_000) {
      return mobileError(`A block can last up to ${MAX_BLOCK_DAYS} days. Pause bookings for longer.`, 400, { field: "end_time" }, "VALIDATION_ERROR");
    }
    if (end <= new Date()) return mobileError("This time has already passed", 400, { field: "end_time" }, "VALIDATION_ERROR");
    const reason = typeof body?.reason === "string" ? body.reason.trim().slice(0, 120) || null : null;

    const team = await Employee.find({ business_id: businessId, is_active: { $ne: false } }).select("full_name").lean<any[]>();
    let chosen = team;
    if (body?.employee_ids != null) {
      const ids = body.employee_ids;
      if (!Array.isArray(ids) || !ids.length || !ids.every((x: unknown) => typeof x === "string" && mongoose.isValidObjectId(x))) {
        return mobileError("employee_ids must be a list of team member ids", 400, { field: "employee_ids" }, "VALIDATION_ERROR");
      }
      chosen = team.filter((e) => ids.includes(String(e._id)));
      if (chosen.length !== new Set(ids).size) {
        return mobileError("Some of those team members aren't in this business", 400, { field: "employee_ids" }, "VALIDATION_ERROR");
      }
    }
    if (!chosen.length) {
      return mobileError("Add your team first, or pause bookings to stop all bookings", 409, null, "NO_TEAM_MEMBERS");
    }

    const group = randomUUID();
    const rows = await EmployeeTimeOff.insertMany(
      chosen.map((e) => ({
        employee_id: e._id,
        type: BLOCK_TYPE,
        start_time: start,
        end_time: end,
        approved: true,
        reason: reason ?? undefined,
        business_id: businessId,
        block_group: group,
        blocked_by: new mongoose.Types.ObjectId(access.person.id),
      })),
    );
    const clashes = await Booking.countDocuments({
      business_id: businessId,
      employee_id: { $in: chosen.map((e) => e._id) },
      status: { $in: ["pending", "confirmed", "rescheduled", "arrived"] },
      start_time: { $lt: end },
      end_time: { $gt: start },
    });
    const [block] = groupBlocks(
      rows.map((r: any) => r.toObject()),
      new Map(chosen.map((e) => [String(e._id), e.full_name])),
    );
    return mobileOk({ block, bookings_in_block: clashes }, null, 201);
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}
