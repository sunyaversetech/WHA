import { NextRequest } from "next/server";
import { connectToDb } from "@/lib/db";
import EventAlert from "@/server/models/EventAlert.model";
import BusinessFollow from "@/server/models/BusinessFollow.model";
import { mobileOk, mobileError } from "@/server/lib/mobileResponse";
import { requireSignedIn } from "@/server/lib/mobileBusinessAuth";
import { loadAlertableEvent, ticketState } from "@/server/lib/eventAlerts";

type Props = { params: Promise<{ id: string }> };

/** The signed-in person's state on an event page: reminders, waitlists, following its organiser. */
export async function GET(req: NextRequest, { params }: Props) {
  try {
    await connectToDb();
    const signedIn = await requireSignedIn(req);
    if (!signedIn.ok) return signedIn.response;
    const { id } = await params;
    const e = await loadAlertableEvent(id);
    if (!e) return mobileError("Event not found", 404, null, "EVENT_NOT_FOUND");
    const userId = signedIn.person.id;
    const [alerts, following, followers] = await Promise.all([
      EventAlert.find({ user_id: userId, event_id: e._id }).lean<any[]>(),
      e.user ? BusinessFollow.exists({ user_id: userId, business_id: e.user }) : null,
      e.user ? BusinessFollow.countDocuments({ business_id: e.user }) : 0,
    ]);
    const t = ticketState(e);
    return mobileOk({
      reminders: { on_sale: alerts.some((a) => a.kind === "on_sale" && !a.notified_at), before: alerts.some((a) => a.kind === "before") },
      waitlists: alerts.filter((a) => a.kind === "waitlist" && !a.notified_at).map((a) => (a.option_id ? String(a.option_id) : null)),
      tickets: { presale: t.presale, sale_date: t.sale_date, on_sale: t.on_sale },
      organiser: e.user ? { id: String(e.user), following: !!following, followers } : null,
    });
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}
