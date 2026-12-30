import { NextRequest, NextResponse } from "next/server";
import { connectToDb } from "@/lib/db";
import { getAuthUserDetailed, bearerRejectionResponse } from "@/server/lib/getAuthUser";
import ContentReport, { REPORT_NOTE_MAX, REPORT_REASONS, REPORT_TARGETS, type ReportReason, type ReportTarget } from "@/server/models/ContentReport.model";
import { REPORTS_PER_DAY, resolveReportTarget } from "@/server/lib/moderation";
import { notifyAdmins } from "@/server/lib/adminNotify";

// POST { target_type: "review" | "business" | "event", target_id, reason, note? }
// A signed-in person (website session or mobile bearer token) reports a
// review or a listing to WHA. One report per person per thing.

const invalid = (field: string, message: string) => NextResponse.json({ error: message, message, field }, { status: 400 });

const REASON_TEXT: Record<ReportReason, string> = {
  spam: "spam",
  offensive: "offensive",
  fake: "fake",
  wrong_info: "wrong information",
  other: "another reason",
};

export async function POST(req: NextRequest) {
  try {
    await connectToDb();
    const authResult = await getAuthUserDetailed(req);
    if (!authResult.user) {
      if (authResult.viaBearer) return bearerRejectionResponse(authResult.reason);
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const person = authResult.user;

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) return invalid("body", "Send a JSON object");
    const { target_type, target_id, reason, note } = body as Record<string, unknown>;
    if (typeof target_type !== "string" || !REPORT_TARGETS.includes(target_type as ReportTarget)) {
      return invalid("target_type", `target_type must be one of: ${REPORT_TARGETS.join(", ")}`);
    }
    if (typeof target_id !== "string" || !target_id.trim() || target_id.length > 120) return invalid("target_id", "target_id is not valid");
    if (typeof reason !== "string" || !REPORT_REASONS.includes(reason as ReportReason)) {
      return invalid("reason", `reason must be one of: ${REPORT_REASONS.join(", ")}`);
    }
    if (note !== undefined && note !== null && typeof note !== "string") return invalid("note", "note must be text");
    const noteText = typeof note === "string" ? note.trim() : "";
    if (noteText.length > REPORT_NOTE_MAX) return invalid("note", `Keep the note to ${REPORT_NOTE_MAX} characters`);
    if (reason === "other" && noteText.length < 3) return invalid("note", "Tell us what is wrong");

    const type = target_type as ReportTarget;
    const target = await resolveReportTarget(type, target_id.trim());
    if (!target) {
      const what = type === "review" ? "Review" : type === "business" ? "Business" : "Event";
      return NextResponse.json({ error: `${what} not found`, message: `${what} not found`, field: "target_id" }, { status: 404 });
    }
    if (target.author_id === person.id) {
      return NextResponse.json({ error: "You can’t report your own review", message: "You can’t report your own review", code: "OWN_CONTENT" }, { status: 400 });
    }

    const already = await ContentReport.exists({ reporter_id: person.id, target_type: type, target_id: target.target_id });
    if (already) {
      return NextResponse.json({ error: "You have already reported this", message: "You have already reported this", code: "ALREADY_REPORTED" }, { status: 409 });
    }
    const today = await ContentReport.countDocuments({ reporter_id: person.id, created_at: { $gte: new Date(Date.now() - 24 * 3_600_000) } });
    if (today >= REPORTS_PER_DAY) {
      return NextResponse.json(
        { error: "You have made a lot of reports today. Try again tomorrow.", message: "You have made a lot of reports today. Try again tomorrow.", code: "TOO_MANY_REPORTS" },
        { status: 429 },
      );
    }

    let report: any;
    try {
      report = await ContentReport.create({
        reporter_id: person.id,
        target_type: type,
        target_id: target.target_id,
        business_id: target.business_id,
        reason,
        note: noteText || null,
        snapshot: target.snapshot,
      });
    } catch (err: any) {
      if (err?.code === 11000) {
        return NextResponse.json({ error: "You have already reported this", message: "You have already reported this", code: "ALREADY_REPORTED" }, { status: 409 });
      }
      throw err;
    }

    const what = type === "review" ? "A review" : type === "business" ? "A business" : "An event";
    await notifyAdmins({
      kind: "content_reported",
      title: `${what} was reported`,
      body: `${what}${target.snapshot.title ? ` (${target.snapshot.title})` : ""} was reported as ${REASON_TEXT[reason as ReportReason]}.`,
      business_id: target.business_id,
      href: `/super-admin/moderation?report=${report._id}`,
      // One bell notice per reported thing per day, however many people report it.
      dedupe_key: `report:${type}:${target.target_id}:${new Date().toISOString().slice(0, 10)}`,
    });

    return NextResponse.json({ data: { id: String(report._id), status: "open" }, message: "Thanks. We’ll take a look." }, { status: 201 });
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || "Internal Server Error" }, { status: 500 });
  }
}
