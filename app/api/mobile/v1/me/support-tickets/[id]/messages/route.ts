import { NextRequest } from "next/server";
import mongoose from "mongoose";
import { connectToDb } from "@/lib/db";
import SupportTicket, { TICKET_MESSAGES_MAX } from "@/server/models/SupportTicket.model";
import { mobileOk, mobileError } from "@/server/lib/mobileResponse";
import { requireSignedIn } from "@/server/lib/mobileBusinessAuth";
import { notifyAdmins } from "@/server/lib/adminNotify";
import { allowReply, displayName, isTicketId, ownTicketDetail, parseMessageText, readJsonObject } from "@/server/lib/support";

// Reply on one of your own tickets.
// POST { text (2-4000) } → 201 { data: { ticket }, error: null, meta: null }
// A reply puts a waiting or solved ticket back to open (waiting on WHA).

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    await connectToDb();
    const signedIn = await requireSignedIn(req);
    if (!signedIn.ok) return signedIn.response;
    const person = signedIn.person;

    const { id } = await params;
    if (!isTicketId(id)) return mobileError("Request not found", 404, null, "NOT_FOUND");

    const body = await readJsonObject(req);
    if (!body) return mobileError("We couldn't read that. Try again.", 400, null, "VALIDATION_ERROR");
    const message = parseMessageText(body.text);
    if (!message.ok) return mobileError(message.error.message, 400, { field: message.error.field }, "VALIDATION_ERROR");

    if (!(await allowReply(person.id))) {
      return mobileError("You're sending messages very quickly. Please wait a few minutes.", 429, null, "RATE_LIMITED");
    }

    const now = new Date();
    const mine = { _id: id, user_id: person.id };
    const ticket = await SupportTicket.findOneAndUpdate(
      // Only while the conversation has room for another message.
      { ...mine, [`messages.${TICKET_MESSAGES_MAX - 1}`]: { $exists: false } },
      {
        $push: {
          messages: {
            from: "customer",
            author_id: new mongoose.Types.ObjectId(person.id),
            author_name: displayName(person) || "WHA member",
            text: message.text,
            at: now,
          },
        },
        $set: { status: "open", solved_at: null, last_message_at: now },
      },
      { returnDocument: "after" },
    ).lean<any>();

    if (!ticket) {
      const exists = await SupportTicket.exists(mine);
      if (!exists) return mobileError("Request not found", 404, null, "NOT_FOUND");
      return mobileError("This conversation is full. Please send a new request.", 409, null, "TICKET_FULL");
    }

    await notifyAdmins({
      kind: "support_reply",
      title: `New reply on ${ticket.number}`,
      body: `${ticket.name}: ${ticket.subject}`,
      business_id: ticket.business_id ? String(ticket.business_id) : null,
      href: `/super-admin/support?ticket=${id}`,
    });

    return mobileOk({ ticket: ownTicketDetail(ticket) }, null, 201);
  } catch {
    return mobileError("Something went wrong. Please try again.", 500);
  }
}
