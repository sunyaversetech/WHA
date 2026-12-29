import { NextRequest } from "next/server";
import { connectToDb } from "@/lib/db";
import SupportTicket from "@/server/models/SupportTicket.model";
import { mobileOk, mobileError } from "@/server/lib/mobileResponse";
import { requireSignedIn } from "@/server/lib/mobileBusinessAuth";
import { ownTicketSummary } from "@/server/lib/support";

// The signed-in person's own support tickets, most recent conversation first.
// GET ?page=1&per_page=20
// { data: { tickets: [...] }, error: null, meta: { page, per_page, total, total_pages } }
// To open a ticket: POST /api/support/tickets.

const MAX_PER_PAGE = 50;

export async function GET(req: NextRequest) {
  try {
    await connectToDb();
    const signedIn = await requireSignedIn(req);
    if (!signedIn.ok) return signedIn.response;

    const q = req.nextUrl.searchParams;
    const page = Math.min(1000, Math.max(1, Math.floor(Number(q.get("page")) || 1)));
    const perPage = Math.min(MAX_PER_PAGE, Math.max(1, Math.floor(Number(q.get("per_page")) || 20)));

    const filter = { user_id: signedIn.person.id };
    const [total, tickets] = await Promise.all([
      SupportTicket.countDocuments(filter),
      SupportTicket.find(filter)
        .select({ number: 1, subject: 1, category: 1, status: 1, created_at: 1, last_message_at: 1, "messages.from": 1 })
        .sort({ last_message_at: -1, _id: -1 })
        .skip((page - 1) * perPage)
        .limit(perPage)
        .lean<any[]>(),
    ]);

    return mobileOk(
      { tickets: tickets.map(ownTicketSummary) },
      { page, per_page: perPage, total, total_pages: Math.max(1, Math.ceil(total / perPage)) },
    );
  } catch {
    return mobileError("Something went wrong. Please try again.", 500);
  }
}
