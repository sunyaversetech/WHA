import { NextRequest } from "next/server";
import { connectToDb } from "@/lib/db";
import EventAlert from "@/server/models/EventAlert.model";
import { mobileOk, mobileError } from "@/server/lib/mobileResponse";
import { requireSignedIn } from "@/server/lib/mobileBusinessAuth";
import { eventStarted, loadAlertableEvent, ticketState } from "@/server/lib/eventAlerts";

type Props = { params: Promise<{ id: string }> };

const KINDS = ["on_sale", "before"] as const;

function kindOf(raw: unknown) {
  const k = raw ?? "on_sale";
  return (KINDS as readonly unknown[]).includes(k) ? (k as (typeof KINDS)[number]) : null;
}

/**
 * Turn on a reminder: { kind: "on_sale" (default) | "before" }. on_sale is for
 * events whose tickets aren't on sale yet (409 ALREADY_ON_SALE); before is the
 * day before the event.
 */
export async function POST(req: NextRequest, { params }: Props) {
  try {
    await connectToDb();
    const signedIn = await requireSignedIn(req);
    if (!signedIn.ok) return signedIn.response;
    const { id } = await params;
    const body = await req.json().catch(() => ({}));
    const kind = kindOf(body?.kind);
    if (!kind) return mobileError('kind must be "on_sale" or "before"', 400, { field: "kind" }, "VALIDATION_ERROR");
    const e = await loadAlertableEvent(id);
    if (!e) return mobileError("Event not found", 404, null, "EVENT_NOT_FOUND");
    if (eventStarted(e)) return mobileError("This event has already started", 409, null, "EVENT_STARTED");
    const t = ticketState(e);
    if (kind === "on_sale" && !t.presale) return mobileError("Tickets are already on sale (or not sold in WHA)", 409, null, "ALREADY_ON_SALE");
    await EventAlert.updateOne(
      { user_id: signedIn.person.id, event_id: e._id, kind, option_id: null },
      { $set: { notified_at: null }, $setOnInsert: { created_at: new Date() } },
      { upsert: true },
    );
    return mobileOk({ reminder: { kind, on: true, sale_date: kind === "on_sale" ? t.sale_date : null } });
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}

/** Turn a reminder off: ?kind=on_sale|before. */
export async function DELETE(req: NextRequest, { params }: Props) {
  try {
    await connectToDb();
    const signedIn = await requireSignedIn(req);
    if (!signedIn.ok) return signedIn.response;
    const { id } = await params;
    const kind = kindOf(new URL(req.url).searchParams.get("kind"));
    if (!kind) return mobileError('kind must be "on_sale" or "before"', 400, { field: "kind" }, "VALIDATION_ERROR");
    const e = await loadAlertableEvent(id);
    if (!e) return mobileError("Event not found", 404, null, "EVENT_NOT_FOUND");
    await EventAlert.deleteOne({ user_id: signedIn.person.id, event_id: e._id, kind, option_id: null });
    return mobileOk({ reminder: { kind, on: false } });
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}
