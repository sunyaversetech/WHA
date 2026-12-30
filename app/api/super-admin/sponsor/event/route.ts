import { connectToDb } from "@/lib/db";
import Event from "@/server/models/Event.model";
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { NextResponse } from "next/server";
import { recordAudit } from "@/server/lib/audit";
import { sessionActor } from "@/server/lib/auditActor";

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || session.user.category !== "super-admin") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    await connectToDb();
    const body = await req.json();
    const { sponser, id } = body;
    const newSponsor = await Event.findByIdAndUpdate(
      id,
      { isSponsor: sponser },
      { upsert: true, new: true, runValidators: true },
    );
    await recordAudit(sessionActor(session), {
      area: "content",
      action: newSponsor?.isSponsor ? "event.sponsor" : "event.unsponsor",
      target: { type: "event", id: id ? String(id) : null, label: newSponsor?.title ?? null },
      summary: `${newSponsor?.isSponsor ? "Marked" : "Unmarked"} the event ${newSponsor?.title || "(no title)"} as sponsored`,
      details: { sponsor: !!newSponsor?.isSponsor },
    });
    return NextResponse.json(
      { data: newSponsor, message: "Sponsor Updated successfully" },
      { status: 201 },
    );
  } catch (error: any) {
    return NextResponse.json({ message: error.message }, { status: 400 });
  }
}
