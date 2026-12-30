import { NextResponse } from "next/server";
import { connectToDb } from "@/lib/db";
import { requireSuperAdmin } from "@/server/lib/superAdminAuth";
import ContentReport from "@/server/models/ContentReport.model";
import User from "@/server/models/Auth.model";
import { isOid, reportRows } from "@/server/lib/moderation";

// GET: one report, with every report made about the same review or listing.

const displayName = (u: any) => u?.name || [u?.first_name, u?.last_name].filter(Boolean).join(" ") || null;

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireSuperAdmin();
    if (!auth.ok) return auth.response;
    const { id } = await params;
    if (!isOid(id)) return NextResponse.json({ error: "Report not found" }, { status: 404 });

    await connectToDb();
    const report: any = await ContentReport.findById(id).lean();
    if (!report) return NextResponse.json({ error: "Report not found" }, { status: 404 });

    const [rows, all] = await Promise.all([
      reportRows([report]),
      ContentReport.find({ target_type: report.target_type, target_id: report.target_id })
        .select("reporter_id reason note status outcome created_at")
        .sort({ created_at: -1 })
        .limit(100)
        .lean<any[]>(),
    ]);
    const reporters = await User.find({ _id: { $in: all.map((r) => r.reporter_id) } }).select("name first_name last_name email").lean<any[]>();
    const byId = new Map(reporters.map((u) => [String(u._id), u]));

    return NextResponse.json({
      data: {
        ...rows[0],
        // Newest first, this report included.
        reports: all.map((r) => {
          const u = byId.get(String(r.reporter_id));
          return {
            id: String(r._id),
            reporter: u ? { id: String(u._id), name: displayName(u) as string | null, email: (u.email ?? null) as string | null } : null,
            reason: r.reason as string,
            note: (r.note ?? null) as string | null,
            status: r.status as "open" | "done",
            outcome: (r.outcome ?? null) as "kept" | "hidden" | "removed" | null,
            created_at: new Date(r.created_at).toISOString(),
          };
        }),
      },
    });
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || "Internal Server Error" }, { status: 500 });
  }
}
