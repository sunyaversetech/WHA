import { NextRequest } from "next/server";
import mongoose from "mongoose";
import { connectToDb } from "@/lib/db";
import EventAlert from "@/server/models/EventAlert.model";
import { mobileOk, mobileError } from "@/server/lib/mobileResponse";
import { requireSignedIn } from "@/server/lib/mobileBusinessAuth";
import { eventStarted, loadAlertableEvent, ticketState } from "@/server/lib/eventAlerts";

type Props = { params: Promise<{ id: string }> };

function optionOf(raw: unknown): { ok: true; id: string | null } | { ok: false } {
  if (raw == null || raw === "") return { ok: true, id: null };
  return typeof raw === "string" && mongoose.isValidObjectId(raw) ? { ok: true, id: raw } : { ok: false };
}

/**
 * Join the waitlist for sold-out tickets: { option_id } (leave it out for a
 * full registration). Everyone waiting is told when some come back; it
 * doesn't hold tickets. 409 NOT_SOLD_OUT when they can be bought now.
 */
export async function POST(req: NextRequest, { params }: Props) {
  try {
    await connectToDb();
    const signedIn = await requireSignedIn(req);
    if (!signedIn.ok) return signedIn.response;
    const { id } = await params;
    const body = await req.json().catch(() => ({}));
    const opt = optionOf(body?.option_id);
    if (!opt.ok) return mobileError("option_id is not valid", 400, { field: "option_id" }, "VALIDATION_ERROR");
    const e = await loadAlertableEvent(id);
    if (!e) return mobileError("Event not found", 404, null, "EVENT_NOT_FOUND");
    if (eventStarted(e)) return mobileError("This event has already started", 409, null, "EVENT_STARTED");
    const t = ticketState(e);
    if (opt.id && !t.hasOption(opt.id)) return mobileError("Ticket type not found", 404, { field: "option_id" }, "OPTION_NOT_FOUND");
    if (!opt.id && e.price_category !== "registration") {
      return mobileError("option_id is required for ticketed events", 400, { field: "option_id" }, "VALIDATION_ERROR");
    }
    if (!t.soldOut(opt.id)) return mobileError("These aren't sold out: get them now", 409, null, "NOT_SOLD_OUT");
    await EventAlert.updateOne(
      { user_id: signedIn.person.id, event_id: e._id, kind: "waitlist", option_id: opt.id ? new mongoose.Types.ObjectId(opt.id) : null },
      { $set: { notified_at: null }, $setOnInsert: { created_at: new Date() } },
      { upsert: true },
    );
    return mobileOk({ waitlist: { option_id: opt.id, on: true } });
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}

/** Leave the waitlist: ?option_id= (none for a registration). */
export async function DELETE(req: NextRequest, { params }: Props) {
  try {
    await connectToDb();
    const signedIn = await requireSignedIn(req);
    if (!signedIn.ok) return signedIn.response;
    const { id } = await params;
    const opt = optionOf(new URL(req.url).searchParams.get("option_id"));
    if (!opt.ok) return mobileError("option_id is not valid", 400, { field: "option_id" }, "VALIDATION_ERROR");
    if (!mongoose.isValidObjectId(id)) return mobileError("Event not found", 404, null, "EVENT_NOT_FOUND");
    await EventAlert.deleteOne({
      user_id: signedIn.person.id,
      event_id: id,
      kind: "waitlist",
      option_id: opt.id ? new mongoose.Types.ObjectId(opt.id) : null,
    });
    return mobileOk({ waitlist: { option_id: opt.id, on: false } });
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}
