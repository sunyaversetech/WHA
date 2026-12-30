import { NextRequest, NextResponse } from "next/server";
import mongoose from "mongoose";
import { connectToDb } from "@/lib/db";
import SupportTicket, { TICKET_MESSAGES_MAX } from "@/server/models/SupportTicket.model";
import { requireSuperAdmin } from "@/server/lib/superAdminAuth";
import { notifyUser } from "@/server/lib/notify";
import { cleanLine, isTicketId, parseMessageText, readJsonObject, sendTicketReplyEmail } from "@/server/lib/support";
import { loadAdminTicket } from "@/server/lib/supportAdmin";

// Reply to a support ticket as WHA.
// POST { text (2-4000) } → 201 { data: ticket with messages, email_sent, notified }
// Adds the message, records the first reply time (once), moves the ticket to
// "waiting", emails the person and, when they have an account, notifies them
// in the app. email_sent is false when the mail service refused the email: the
// reply is still saved.

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireSuperAdmin();
    if (!auth.ok) return auth.response;
    const { id } = await params;
    if (!isTicketId(id)) return NextResponse.json({ error: "Ticket not found" }, { status: 404 });

    const body = await readJsonObject(req);
    if (!body) return NextResponse.json({ error: "Send a JSON object" }, { status: 400 });
    const message = parseMessageText(body.text);
    if (!message.ok) return NextResponse.json({ error: message.error.message }, { status: 400 });

    await connectToDb();
    const now = new Date();
    const saved = await SupportTicket.findOneAndUpdate(
      { _id: id, [`messages.${TICKET_MESSAGES_MAX - 1}`]: { $exists: false } },
      {
        $push: {
          messages: {
            from: "admin",
            author_id: new mongoose.Types.ObjectId(auth.adminId),
            author_name: cleanLine(auth.name).slice(0, 80),
            text: message.text,
            at: now,
          },
        },
        $set: { status: "waiting", solved_at: null, last_message_at: now },
      },
      { returnDocument: "after" },
    )
      .select("number subject email user_id")
      .lean<any>();

    if (!saved) {
      const exists = await SupportTicket.exists({ _id: id });
      if (!exists) return NextResponse.json({ error: "Ticket not found" }, { status: 404 });
      return NextResponse.json({ error: `This conversation has reached ${TICKET_MESSAGES_MAX} messages and can't take more.` }, { status: 409 });
    }

    // Only the first reply sets this.
    await SupportTicket.updateOne({ _id: id, first_reply_at: null }, { $set: { first_reply_at: now } });

    // Neither of these throws; each reports whether it worked.
    const emailSent = await sendTicketReplyEmail(saved, message.text);
    const notified = saved.user_id
      ? await notifyUser(String(saved.user_id), {
          kind: "support_reply",
          title: "WHA Support replied",
          body: `${saved.number}: ${saved.subject}`,
          href: `/support/requests/${id}`,
          related_id: id,
        })
      : false;

    const ticket = await loadAdminTicket(id);
    if (!ticket) return NextResponse.json({ error: "Ticket not found" }, { status: 404 });
    return NextResponse.json({ data: ticket, email_sent: emailSent, notified }, { status: 201 });
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || "Internal Server Error" }, { status: 500 });
  }
}
