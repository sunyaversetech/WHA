import { connectToDb } from "@/lib/db";
import { getServerSession } from "next-auth";
import { NextRequest, NextResponse } from "next/server";
import { authOptions } from "../../../auth/[...nextauth]/route";
import Event from "@/server/models/Event.model";
import { deleteFromS3 } from "@/server/lib/function";
import { recordAudit } from "@/server/lib/audit";
import { sessionActor } from "@/server/lib/auditActor";

type RouteContext = {
  params: Promise<{ id: string }>;
};
export async function POST(req: NextRequest, { params }: RouteContext) {
  try {
    await connectToDb();

    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id: eventId } = await params;
    const currentUserCategory = (session.user as any).category;

    if (currentUserCategory !== "super-admin") {
      return NextResponse.json(
        { error: "You are not authorized to delete this event" },
        { status: 403 },
      );
    }

    const event = await Event.findById(eventId);
    if (!event) {
      return NextResponse.json({ error: "Review not found" }, { status: 404 });
    }

    await deleteFromS3(event.image);
    await Event.findByIdAndDelete(eventId);
    await recordAudit(sessionActor(session), {
      area: "content",
      action: "event.delete",
      target: { type: "event", id: String(event._id), label: event.title ?? null },
      summary: `Deleted the event ${event.title || "(no title)"}`,
      details: { business_id: event.user ? String(event.user) : null },
    });

    return NextResponse.json({ message: "Review deleted successfully" });
  } catch (error: any) {
    console.error("Delete Error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
