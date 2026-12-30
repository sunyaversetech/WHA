import { NextRequest, NextResponse } from "next/server";
import { connectToDb } from "@/lib/db";
import AskLog from "@/server/models/AskLog.model";
import { requireSuperAdmin } from "@/server/lib/superAdminAuth";
import { recordAudit } from "@/server/lib/audit";
import { getSetting, setSetting } from "@/server/lib/platformSettings";
import { ASK_SETTING_KEYS, readHandled, withHandled } from "@/server/lib/askLog";

// "Questions with no good answer": questions from the last 7 days that found
// nothing, or nothing as asked (the answer looked wider), grouped by the
// question in a plain form. Follow-ups ("free ones") and failed requests are
// left out.
//
// GET ?page=1&per_page=25 → { data: [{ key, question, asked, no_results,
//   looked_wider, cities, last_asked }], page, per_page, total, total_pages }
// POST { key } marks a group as handled: it leaves the list until the same
//   question finds nothing again.

const DAY = 86_400_000;
const MAX_GROUPS = 300;
const MAX_PER_PAGE = 50;

type Group = { _id: string; question: string; asked: number; no_results: number; cities: (string | null)[]; last_asked: Date };

export async function GET(req: NextRequest) {
  try {
    const auth = await requireSuperAdmin();
    if (!auth.ok) return auth.response;
    const q = req.nextUrl.searchParams;
    const page = Math.max(1, Math.floor(Number(q.get("page")) || 1));
    const perPage = Math.min(MAX_PER_PAGE, Math.max(1, Math.floor(Number(q.get("per_page")) || 25)));

    await connectToDb();
    const [groups, saved] = await Promise.all([
      AskLog.aggregate<Group>([
        {
          $match: {
            created_at: { $gte: new Date(Date.now() - 7 * DAY) },
            follow_up: { $ne: true },
            error: { $ne: true },
            $or: [{ results: 0 }, { relaxed: true }],
          },
        },
        { $sort: { created_at: 1 } },
        {
          $group: {
            _id: "$key",
            question: { $last: "$question" },
            asked: { $sum: 1 },
            no_results: { $sum: { $cond: [{ $eq: ["$results", 0] }, 1, 0] } },
            cities: { $addToSet: "$city" },
            last_asked: { $max: "$created_at" },
          },
        },
        { $sort: { asked: -1, last_asked: -1 } },
        { $limit: MAX_GROUPS },
      ]),
      getSetting<unknown>(ASK_SETTING_KEYS.handled, []),
    ]);

    const handledAt = new Map(readHandled(saved).map((h) => [h.key, Date.parse(h.at)]));
    const open = groups.filter((g) => {
      const at = handledAt.get(g._id);
      return at === undefined || new Date(g.last_asked).getTime() > at;
    });
    const total = open.length;
    const data = open.slice((page - 1) * perPage, page * perPage).map((g) => ({
      key: g._id,
      question: g.question,
      asked: g.asked,
      no_results: g.no_results,
      looked_wider: g.asked - g.no_results,
      cities: g.cities.filter((c): c is string => !!c).slice(0, 5),
      last_asked: new Date(g.last_asked).toISOString(),
    }));
    return NextResponse.json({ data, page, per_page: perPage, total, total_pages: Math.max(1, Math.ceil(total / perPage)) });
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || "Internal Server Error" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const auth = await requireSuperAdmin();
    if (!auth.ok) return auth.response;
    const body = await req.json().catch(() => null);
    const key = body && typeof body.key === "string" ? body.key.trim() : "";
    if (!key || key.length > 120) return NextResponse.json({ error: "key is not valid", field: "key" }, { status: 400 });

    await connectToDb();
    const current = readHandled(await getSetting<unknown>(ASK_SETTING_KEYS.handled, []));
    await setSetting(ASK_SETTING_KEYS.handled, withHandled(current, key), auth.adminId);
    await recordAudit(auth, {
      area: "content",
      action: "ask_question.handle",
      target: { type: "ask_question", id: null, label: key },
      summary: `Marked the Ask WHA question “${key.slice(0, 80)}” as handled`,
    });
    return NextResponse.json({ data: { key }, message: "Marked as handled" });
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || "Internal Server Error" }, { status: 500 });
  }
}
