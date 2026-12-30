import { NextRequest, NextResponse } from "next/server";
import { connectToDb } from "@/lib/db";
import { requireSuperAdmin } from "@/server/lib/superAdminAuth";
import DisputeCase, { DISPUTE_STATUSES, type DisputeStatus } from "@/server/models/DisputeCase.model";
import Business from "@/server/models/Business.model";
import User from "@/server/models/Auth.model";
import { adminCaseRow, peopleFor, subjectRefs } from "@/server/lib/disputes";

// Refund requests and chargebacks for the admin console.
// GET ?tab=open|waiting|resolved&search=&page=1&per_page=25
//   counts   cases in each tab (never narrowed by the search)
//   data     the tab's cases, newest first

const MAX_PER_PAGE = 50;
// How many customers or businesses a search term may match.
const MATCH_CAP = 500;
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export async function GET(req: NextRequest) {
  try {
    const auth = await requireSuperAdmin();
    if (!auth.ok) return auth.response;

    const q = req.nextUrl.searchParams;
    const tab = (q.get("tab") ?? "open") as DisputeStatus;
    if (!DISPUTE_STATUSES.includes(tab)) {
      return NextResponse.json({ error: `tab must be one of: ${DISPUTE_STATUSES.join(", ")}` }, { status: 400 });
    }
    const search = (q.get("search") ?? "").trim().slice(0, 100);
    const page = Math.max(1, Math.floor(Number(q.get("page")) || 1));
    const perPage = Math.min(MAX_PER_PAGE, Math.max(1, Math.floor(Number(q.get("per_page")) || 25)));

    await connectToDb();

    const filter: Record<string, unknown> = { status: tab };
    if (search) {
      const rx = new RegExp(esc(search), "i");
      const [users, businesses] = await Promise.all([
        User.find({ $or: [{ name: rx }, { email: rx }, { first_name: rx }, { last_name: rx }] }).select("_id").limit(MATCH_CAP).lean<any[]>(),
        Business.find({ business_name: rx }).select("_id").limit(MATCH_CAP).lean<any[]>(),
      ]);
      filter.$or = [
        { case_number: rx },
        { stripe_dispute_id: search },
        { customer_id: { $in: users.map((u) => u._id) } },
        // Stored as a string, as on bookings.
        { business_id: { $in: businesses.map((b) => String(b._id)) } },
      ];
    }

    const [open, waiting, resolved, total, cases] = await Promise.all([
      DisputeCase.countDocuments({ status: "open" }),
      DisputeCase.countDocuments({ status: "waiting" }),
      DisputeCase.countDocuments({ status: "resolved" }),
      DisputeCase.countDocuments(filter),
      DisputeCase.find(filter)
        .select("-messages")
        // Resolved: most recently closed first. Otherwise newest first.
        .sort(tab === "resolved" ? { resolved_at: -1, _id: -1 } : { created_at: -1, _id: -1 })
        .skip((page - 1) * perPage)
        .limit(perPage)
        .lean<any[]>(),
    ]);

    const [people, refs] = await Promise.all([peopleFor(cases), subjectRefs(cases)]);
    return NextResponse.json({
      counts: { open, waiting, resolved },
      data: cases.map((c) => adminCaseRow(c, people, refs.get(String(c._id)) ?? null)),
      page,
      per_page: perPage,
      total,
      total_pages: Math.max(1, Math.ceil(total / perPage)),
    });
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || "Internal Server Error" }, { status: 500 });
  }
}
