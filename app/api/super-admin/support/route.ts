import { NextRequest, NextResponse } from "next/server";
import mongoose from "mongoose";
import { connectToDb } from "@/lib/db";
import SupportTicket, { TICKET_STATUSES, type TicketStatus } from "@/server/models/SupportTicket.model";
import { requireSuperAdmin } from "@/server/lib/superAdminAuth";
import { adminTicketRow, escapeRegex, lookupsFor } from "@/server/lib/supportAdmin";

// Support tickets for the admin console.
// GET ?tab=open|waiting|solved&search=&mine=1&page=1&per_page=25
//   tiles    over every ticket (never narrowed by the filters)
//   counts   tickets in each tab, narrowed by search and "assigned to me"
//   data     the tab's tickets. Open: longest-waiting first. Others: newest first.

const MAX_PER_PAGE = 50;
const DAY = 24 * 60 * 60 * 1000;
// The median is taken over at most this many first replies.
const MAX_REPLY_SAMPLE = 5000;

function median(values: number[]): number | null {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

export async function GET(req: NextRequest) {
  try {
    const auth = await requireSuperAdmin();
    if (!auth.ok) return auth.response;

    const q = req.nextUrl.searchParams;
    const tab = (q.get("tab") ?? "open") as TicketStatus;
    if (!TICKET_STATUSES.includes(tab)) {
      return NextResponse.json({ error: `tab must be one of: ${TICKET_STATUSES.join(", ")}` }, { status: 400 });
    }
    const search = (q.get("search") ?? "").trim().slice(0, 100);
    const mine = q.get("mine") === "1";
    const page = Math.min(10000, Math.max(1, Math.floor(Number(q.get("page")) || 1)));
    const perPage = Math.min(MAX_PER_PAGE, Math.max(1, Math.floor(Number(q.get("per_page")) || 25)));

    await connectToDb();

    const narrow: Record<string, unknown> = {};
    if (mine) narrow.assigned_to = new mongoose.Types.ObjectId(auth.adminId);
    if (search) {
      const rx = new RegExp(escapeRegex(search), "i");
      const or: Record<string, unknown>[] = [{ subject: rx }, { name: rx }, { email: rx }, { number: rx }];
      // "123456" finds T-123456 too.
      if (/^\d{1,6}$/.test(search)) or.push({ number: new RegExp(`^T-\\d*${search}`) });
      narrow.$or = or;
    }
    const filter = { ...narrow, status: tab };
    const since = new Date(Date.now() - 30 * DAY);

    const [byStatus, openAll, solved30, replied, total, tickets] = await Promise.all([
      SupportTicket.aggregate<{ _id: TicketStatus; n: number }>([{ $match: narrow }, { $group: { _id: "$status", n: { $sum: 1 } } }]),
      SupportTicket.countDocuments({ status: "open" }),
      SupportTicket.countDocuments({ status: "solved", solved_at: { $gte: since } }),
      SupportTicket.find({ first_reply_at: { $gte: since } })
        .select("created_at first_reply_at")
        .sort({ first_reply_at: -1 })
        .limit(MAX_REPLY_SAMPLE)
        .lean<any[]>(),
      SupportTicket.countDocuments(filter),
      SupportTicket.find(filter)
        .select({ "messages.text": 0, "messages.author_name": 0, "messages.author_id": 0 })
        .sort(tab === "open" ? { last_message_at: 1, _id: 1 } : { last_message_at: -1, _id: -1 })
        .skip((page - 1) * perPage)
        .limit(perPage)
        .lean<any[]>(),
    ]);

    const counts: Record<TicketStatus, number> = { open: 0, waiting: 0, solved: 0 };
    for (const row of byStatus) if (row._id in counts) counts[row._id] = row.n;

    const minutes = replied
      .map((t) => (new Date(t.first_reply_at).getTime() - new Date(t.created_at).getTime()) / 60000)
      .filter((m) => Number.isFinite(m) && m >= 0);
    const mid = median(minutes);

    const look = await lookupsFor(tickets);

    return NextResponse.json({
      tiles: {
        open: openAll,
        solved_30d: solved30,
        // Minutes from a ticket being opened to its first admin reply, over the
        // tickets first answered in the last 30 days. Null when there are none.
        first_reply_median_minutes: mid === null ? null : Math.round(mid),
        first_reply_sample: minutes.length,
      },
      counts,
      data: tickets.map((t) => adminTicketRow(t, look)),
      page,
      per_page: perPage,
      total,
      total_pages: Math.max(1, Math.ceil(total / perPage)),
    });
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || "Internal Server Error" }, { status: 500 });
  }
}
