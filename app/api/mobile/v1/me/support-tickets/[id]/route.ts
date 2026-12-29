import { NextRequest } from "next/server";
import { connectToDb } from "@/lib/db";
import SupportTicket from "@/server/models/SupportTicket.model";
import { mobileOk, mobileError } from "@/server/lib/mobileResponse";
import { requireSignedIn } from "@/server/lib/mobileBusinessAuth";
import { isTicketId, ownTicketDetail } from "@/server/lib/support";

// One of the signed-in person's own tickets, with the conversation.
// GET → { data: { ticket }, error: null, meta: null }
// Someone else's ticket answers 404, the same as one that doesn't exist.

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    await connectToDb();
    const signedIn = await requireSignedIn(req);
    if (!signedIn.ok) return signedIn.response;

    const { id } = await params;
    if (!isTicketId(id)) return mobileError("Request not found", 404, null, "NOT_FOUND");
    const ticket = await SupportTicket.findOne({ _id: id, user_id: signedIn.person.id }).lean<any>();
    if (!ticket) return mobileError("Request not found", 404, null, "NOT_FOUND");

    return mobileOk({ ticket: ownTicketDetail(ticket) });
  } catch {
    return mobileError("Something went wrong. Please try again.", 500);
  }
}
