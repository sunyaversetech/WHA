import { NextRequest, NextResponse } from "next/server";
import { connectToDb } from "@/lib/db";
import { requireBusinessUser } from "@/server/lib/businessAuth";
import { isObjectIdString } from "@/server/lib/businessAccess";
import Booking from "@/server/models/Booking.model";
import ClientNote from "@/server/models/ClientNote.model";

// Private notes a business keeps about a client. Owners and admins only
// (requireBusinessUser's default roles), and only for people who have booked
// with this business.

type RouteContext = { params: Promise<{ id: string }> };

const MAX_NOTES = 100;
const unauthorised = { webNotBusiness: { body: { error: "Unauthorized" }, status: 401 } };

const view = (n: any) => ({
  id: String(n._id),
  text: n.text,
  author_name: n.author_name || "Team member",
  created_at: n.createdAt,
});

/** True when this person has booked with the business, i.e. is its client. */
async function isClient(businessId: string, clientId: string) {
  return isObjectIdString(clientId) && !!(await Booking.exists({ business_id: businessId, user_id: clientId }));
}

export async function GET(req: NextRequest, { params }: RouteContext) {
  try {
    const auth = await requireBusinessUser(req, unauthorised);
    if (!auth.user) return auth.response;
    const { id } = await params;
    await connectToDb();
    if (!(await isClient(auth.user.id, id))) {
      return NextResponse.json({ error: "Client not found" }, { status: 404 });
    }
    const notes = await ClientNote.find({ business_id: auth.user.id, client_id: id })
      .sort({ createdAt: -1 })
      .limit(MAX_NOTES)
      .lean();
    return NextResponse.json({ data: notes.map(view) });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || "Internal Server Error" }, { status: 500 });
  }
}

/** Body: { text } (1 to 1000 characters). */
export async function POST(req: NextRequest, { params }: RouteContext) {
  try {
    const auth = await requireBusinessUser(req, unauthorised);
    if (!auth.user) return auth.response;
    const { id } = await params;
    await connectToDb();
    if (!(await isClient(auth.user.id, id))) {
      return NextResponse.json({ error: "Client not found" }, { status: 404 });
    }
    const body = await req.json().catch(() => null);
    const text = typeof body?.text === "string" ? body.text.trim() : "";
    if (!text || text.length > 1000) {
      return NextResponse.json({ error: "A note must be 1 to 1000 characters" }, { status: 400 });
    }
    if ((await ClientNote.countDocuments({ business_id: auth.user.id, client_id: id })) >= MAX_NOTES) {
      return NextResponse.json({ error: `A client can have up to ${MAX_NOTES} notes. Delete one first.` }, { status: 409 });
    }
    const note = await ClientNote.create({
      business_id: auth.user.id,
      client_id: id,
      text,
      author_id: auth.person.id,
      author_name: auth.person.name ?? "",
    });
    return NextResponse.json({ data: view(note) }, { status: 201 });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || "Internal Server Error" }, { status: 500 });
  }
}
