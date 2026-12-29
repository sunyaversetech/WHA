import { NextRequest, NextResponse } from "next/server";
import { connectToDb } from "@/lib/db";
import { requireSuperAdmin } from "@/server/lib/superAdminAuth";
import ContentReport from "@/server/models/ContentReport.model";
import Business from "@/server/models/Business.model";
import User from "@/server/models/Auth.model";
import { reportRows } from "@/server/lib/moderation";

// Reports of reviews, businesses and events for the admin console.
// GET ?tab=open|done&search=&page=1&per_page=25
//   counts   reports in each tab (never narrowed by the search)
//   data     the tab's reports, newest first (done: most recently handled first)

const TABS = ["open", "done"] as const;
type Tab = (typeof TABS)[number];
const MAX_PER_PAGE = 50;
const MATCH_CAP = 500;
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export async function GET(req: NextRequest) {
  try {
    const auth = await requireSuperAdmin();
    if (!auth.ok) return auth.response;

    const q = req.nextUrl.searchParams;
    const tab = (q.get("tab") ?? "open") as Tab;
    if (!TABS.includes(tab)) return NextResponse.json({ error: `tab must be one of: ${TABS.join(", ")}` }, { status: 400 });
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
      const userIds = users.map((u) => u._id);
      filter.$or = [
        // Who reported it, who wrote it, the business, or words in the review or listing name.
        { reporter_id: { $in: userIds } },
        { "snapshot.author_id": { $in: userIds.map(String) } },
        { business_id: { $in: businesses.map((b) => String(b._id)) } },
        { "snapshot.text": rx },
        { "snapshot.title": rx },
      ];
    }

    const [open, done, total, reports] = await Promise.all([
      ContentReport.countDocuments({ status: "open" }),
      ContentReport.countDocuments({ status: "done" }),
      ContentReport.countDocuments(filter),
      ContentReport.find(filter)
        .sort(tab === "done" ? { handled_at: -1, _id: -1 } : { created_at: -1, _id: -1 })
        .skip((page - 1) * perPage)
        .limit(perPage)
        .lean<any[]>(),
    ]);

    return NextResponse.json({
      counts: { open, done },
      data: await reportRows(reports),
      page,
      per_page: perPage,
      total,
      total_pages: Math.max(1, Math.ceil(total / perPage)),
    });
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || "Internal Server Error" }, { status: 500 });
  }
}
