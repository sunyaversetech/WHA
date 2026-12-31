import mongoose from "mongoose";
import PosOrder from "@/server/models/PosOrder.model";
import PosShift from "@/server/models/PosShift.model";
import type { AuthUser } from "./authUser";
import type { MemberRole } from "@/server/models/BusinessMember.model";
import { businessTz } from "./bizBookings";
import { fmtTime, localDate } from "./feedTime";
import { bad, fail, isCents, isId, KEY, personName, text, type PosFail } from "./posCommon";

// Shifts at the register: open with a float, note cash put in or taken out,
// then count the drawer and close. Any member can run one; past shifts are
// for owners and admins.

const MAX_MOVEMENTS = 200;
const isCash = (v: unknown): v is number => isCents(v) && v % 5 === 0;
const CASH_HINT = "Enter an amount in steps of 5 cents";

/** The open shift new sales and refunds belong to, or null. */
export const openShiftId = async (businessId: string) =>
  (await PosShift.findOne({ business_id: businessId, status: "open" }).select("_id").lean<{ _id: mongoose.Types.ObjectId }>())?._id ?? null;

type Taken = { sales: number; cash: number; card: number; cashBack: number; cardBack: number };

async function takenIn(businessId: string, ids: mongoose.Types.ObjectId[]) {
  const out = new Map<string, Taken>(ids.map((id) => [String(id), { sales: 0, cash: 0, card: 0, cashBack: 0, cardBack: 0 }]));
  if (!ids.length) return out;
  const [counts, paid, back] = await Promise.all([
    PosOrder.aggregate([{ $match: { business_id: businessId, shift_id: { $in: ids } } }, { $group: { _id: "$shift_id", n: { $sum: 1 } } }]),
    PosOrder.aggregate([
      { $match: { business_id: businessId, shift_id: { $in: ids } } },
      { $unwind: "$payments" },
      { $group: { _id: { s: "$shift_id", m: "$payments.method" }, n: { $sum: "$payments.amount_cents" } } },
    ]),
    PosOrder.aggregate([
      { $match: { business_id: businessId, "refunds.shift_id": { $in: ids } } },
      { $unwind: "$refunds" },
      { $match: { "refunds.shift_id": { $in: ids } } },
      { $group: { _id: { s: "$refunds.shift_id", m: "$refunds.method" }, n: { $sum: "$refunds.paid_out_cents" } } },
    ]),
  ]);
  for (const r of counts) out.get(String(r._id))!.sales = r.n;
  for (const r of paid) out.get(String(r._id.s))![r._id.m === "cash" ? "cash" : "card"] = r.n;
  for (const r of back) out.get(String(r._id.s))![r._id.m === "cash" ? "cashBack" : "cardBack"] = r.n;
  return out;
}

function shiftView(s: any, t: Taken, tz: string) {
  const when = (d: Date) => ({ date: localDate(new Date(d), tz), time_text: fmtTime(new Date(d), tz) });
  const moved = (type: "in" | "out") => (s.movements as any[]).filter((m) => m.type === type).reduce((n, m) => n + m.amount_cents, 0) as number;
  const cashIn = moved("in");
  const cashOut = moved("out");
  const expected = (s.float_cents as number) + t.cash - t.cashBack + cashIn - cashOut;
  const counted = (s.counted_cents ?? null) as number | null;
  return {
    id: String(s._id),
    status: s.status as "open" | "closed",
    opened: { ...when(s.opened_at), by_name: (s.opened_by_name ?? null) as string | null },
    closed: s.closed_at ? { ...when(s.closed_at), by_name: (s.closed_by_name ?? null) as string | null } : null,
    sales: t.sales,
    float_cents: s.float_cents as number,
    cash_sales_cents: t.cash,
    cash_refunds_cents: t.cashBack,
    card_cents: t.card - t.cardBack,
    cash_in_cents: cashIn,
    cash_out_cents: cashOut,
    /** What should be in the drawer. */
    expected_cents: expected,
    counted_cents: counted,
    /** Counted less expected: below zero is short, above is over. */
    difference_cents: counted == null ? null : counted - expected,
    note: (s.note ?? null) as string | null,
    movements: (s.movements as any[]).map((m) => ({
      type: m.type as "in" | "out",
      amount_cents: m.amount_cents as number,
      reason: m.reason as string,
      by_name: (m.by_name ?? null) as string | null,
      ...when(m.at),
    })),
  };
}
export type PosShiftView = ReturnType<typeof shiftView>;

async function views(business: any, shifts: any[]) {
  const taken = await takenIn(String(business._id), shifts.map((s) => s._id));
  const tz = businessTz(business);
  return shifts.map((s) => shiftView(s, taken.get(String(s._id))!, tz));
}
const view = async (business: any, shift: any) => (await views(business, [shift]))[0];

/** The open shift, whether shifts are in use here, and (for owners and admins) the last 30 closed ones. */
export async function listShifts(business: any, role: MemberRole) {
  const business_id = String(business._id);
  const [open, past] = await Promise.all([
    PosShift.findOne({ business_id, status: "open" }).lean<any>(),
    PosShift.find({ business_id, status: "closed" }).sort({ opened_at: -1 }).limit(role === "staff" ? 1 : 30).lean<any[]>(),
  ]);
  const all = await views(business, [...(open ? [open] : []), ...(role === "staff" ? [] : past)]);
  return {
    current: open ? all[0] : null,
    in_use: !!open || past.length > 0,
    past: open ? all.slice(1) : all,
  };
}
export type PosShifts = Awaited<ReturnType<typeof listShifts>>;

type Result = { ok: true; shift: PosShiftView } | PosFail;

/** { float_cents } */
export async function openShift(business: any, person: AuthUser, body: any, now = new Date()): Promise<Result> {
  if (!isCash(body?.float_cents)) return bad("float_cents", CASH_HINT);
  await PosShift.init(); // the unique index is what keeps it to one open shift
  try {
    const shift = await PosShift.create({
      business_id: String(business._id),
      float_cents: body.float_cents,
      opened_at: now,
      opened_by_id: person.id,
      opened_by_name: personName(person),
    });
    return { ok: true, shift: await view(business, shift.toObject()) };
  } catch (err: any) {
    if (err?.code === 11000) return fail(409, "SHIFT_OPEN", "A shift is already open on this register.");
    throw err;
  }
}

const findShift = (businessId: string, id: string) => (isId(id) ? PosShift.findOne({ _id: id, business_id: businessId }).lean<any>() : Promise.resolve(null));
const notFound = fail(404, "SHIFT_NOT_FOUND", "Shift not found");
const isClosed = fail(409, "SHIFT_CLOSED", "This shift has already been closed.");

/** Cash put in or taken out, other than for a sale: { key, type: "in" | "out", amount_cents, reason }. */
export async function moveCash(business: any, shiftId: string, person: AuthUser, body: any, now = new Date()): Promise<Result> {
  if (!body || typeof body !== "object") return bad("body", "Send a JSON body");
  if (typeof body.key !== "string" || !KEY.test(body.key)) return bad("key", "key is required");
  if (body.type !== "in" && body.type !== "out") return bad("type", "type must be in or out");
  if (!isCash(body.amount_cents) || body.amount_cents === 0) return bad("amount_cents", CASH_HINT);
  const reason = text(body.reason, 120);
  if (!reason) return bad("reason", "Say what the cash was for");
  const business_id = String(business._id);
  const shift = await findShift(business_id, shiftId);
  if (!shift) return notFound;
  const updated = await PosShift.findOneAndUpdate(
    { _id: shift._id, status: "open", "movements.key": { $ne: body.key }, [`movements.${MAX_MOVEMENTS - 1}`]: { $exists: false } },
    { $push: { movements: { key: body.key, type: body.type, amount_cents: body.amount_cents, reason, by_id: person.id, by_name: personName(person), at: now } } },
    { returnDocument: "after" },
  ).lean<any>();
  if (updated) return { ok: true, shift: await view(business, updated) };
  const fresh = await findShift(business_id, shiftId);
  if (fresh?.movements.some((m: any) => m.key === body.key)) return { ok: true, shift: await view(business, fresh) };
  return fresh?.status === "closed" ? isClosed : fail(409, "TOO_MANY_MOVEMENTS", `A shift can have up to ${MAX_MOVEMENTS} cash movements`);
}

/** Close with the cash counted: { counted_cents, note? }. */
export async function closeShift(business: any, shiftId: string, person: AuthUser, body: any, now = new Date()): Promise<Result> {
  if (!isCash(body?.counted_cents)) return bad("counted_cents", CASH_HINT);
  const business_id = String(business._id);
  const shift = await findShift(business_id, shiftId);
  if (!shift) return notFound;
  const updated = await PosShift.findOneAndUpdate(
    { _id: shift._id, status: "open" },
    { $set: { status: "closed", counted_cents: body.counted_cents, note: text(body.note, 300) || null, closed_at: now, closed_by_id: person.id, closed_by_name: personName(person) } },
    { returnDocument: "after" },
  ).lean<any>();
  if (updated) return { ok: true, shift: await view(business, updated) };
  // The same person sending the same count again (a dropped connection) gets the closed shift.
  const fresh = await findShift(business_id, shiftId);
  if (fresh?.counted_cents === body.counted_cents && String(fresh.closed_by_id) === person.id) return { ok: true, shift: await view(business, fresh) };
  return isClosed;
}
