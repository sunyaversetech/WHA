import { NextRequest, NextResponse } from "next/server";
import { connectToDb } from "@/lib/db";
import { requireBusinessUser } from "@/server/lib/businessAuth";
import { isObjectIdString } from "@/server/lib/businessAccess";
import ClientNote from "@/server/models/ClientNote.model";

type RouteContext = { params: Promise<{ id: string; noteId: string }> };

/** Delete one private note. Scoped to the acting business, so another business's note is never touched. */
export async function DELETE(req: NextRequest, { params }: RouteContext) {
  try {
    const auth = await requireBusinessUser(req, { webNotBusiness: { body: { error: "Unauthorized" }, status: 401 } });
    if (!auth.user) return auth.response;
    const { id, noteId } = await params;
    if (!isObjectIdString(id) || !isObjectIdString(noteId)) {
      return NextResponse.json({ error: "Note not found" }, { status: 404 });
    }
    await connectToDb();
    const gone = await ClientNote.deleteOne({ _id: noteId, business_id: auth.user.id, client_id: id });
    if (!gone.deletedCount) return NextResponse.json({ error: "Note not found" }, { status: 404 });
    return NextResponse.json({ success: true });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || "Internal Server Error" }, { status: 500 });
  }
}
