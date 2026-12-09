import { NextRequest } from "next/server";
import { connectToDb } from "@/lib/db";
import Event from "@/server/models/Event.model";
import { Service } from "@/server/models/Service.model";
import EventAlert from "@/server/models/EventAlert.model";
import SlotWaitlist from "@/server/models/SlotWaitlist.model";
import { mobileOk, mobileError } from "@/server/lib/mobileResponse";
import { requireSignedIn } from "@/server/lib/mobileBusinessAuth";

/** Everything the person is waiting to hear about: reminders, ticket waitlists and full times. */
export async function GET(req: NextRequest) {
  try {
    await connectToDb();
    const signedIn = await requireSignedIn(req);
    if (!signedIn.ok) return signedIn.response;
    const userId = signedIn.person.id;
    const [alerts, slots] = await Promise.all([
      EventAlert.find({ user_id: userId, notified_at: null }).sort({ created_at: -1 }).limit(200).lean<any[]>(),
      SlotWaitlist.find({ user_id: userId, notified_at: null, start_time: { $gt: new Date() } }).sort({ start_time: 1 }).limit(200).lean<any[]>(),
    ]);
    const [events, services] = await Promise.all([
      Event.find({ _id: { $in: alerts.map((a) => a.event_id) }, archived: { $ne: true } }).select("title image options").lean<any[]>(),
      Service.find({ _id: { $in: slots.map((s) => s.service_id) } }).select("name title").lean<any[]>(),
    ]);
    const ev = new Map(events.map((e) => [String(e._id), e]));
    const sv = new Map(services.map((s) => [String(s._id), s]));
    return mobileOk({
      events: alerts
        .filter((a) => ev.has(String(a.event_id)))
        .map((a) => {
          const e = ev.get(String(a.event_id));
          const option = a.option_id ? (e.options ?? []).find((o: any) => String(o._id) === String(a.option_id)) : null;
          return { kind: a.kind, event: { id: String(e._id), title: e.title, image: e.image ?? null }, option: option ? { id: String(option._id), name: option.name } : null };
        }),
      times: slots.map((s) => ({
        service: { id: String(s.service_id), name: sv.get(String(s.service_id))?.title || sv.get(String(s.service_id))?.name || "Service" },
        business_id: s.business_id,
        start_time: new Date(s.start_time).toISOString(),
      })),
    });
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}
