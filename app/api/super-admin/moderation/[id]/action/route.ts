import { NextResponse } from "next/server";
import { connectToDb } from "@/lib/db";
import { requireSuperAdmin } from "@/server/lib/superAdminAuth";
import { recordAudit } from "@/server/lib/audit";
import ContentReport from "@/server/models/ContentReport.model";
import { Review } from "@/server/models/Review.model";
import { refreshBusinessRating } from "@/server/lib/businessRating";
import { closeReports, deleteReview, isOid, tellAuthor } from "@/server/lib/moderation";

// POST { action, reason? } on a report. The action applies to the thing that
// was reported and closes every open report of it.
//   keep     leave it up                                  reason optional
//   hide     reviews: take it off public pages            reason required, sent to the author
//   remove   reviews: delete it for good                  reason required, sent to the author
//   unhide   reviews: put a hidden review back            reason optional
//   done     businesses and events: close with a note saying what was done   reason required

const ACTIONS = ["keep", "hide", "remove", "unhide", "done"] as const;
type Action = (typeof ACTIONS)[number];
const REASON_MAX = 500;

const invalid = (field: string, message: string) => NextResponse.json({ error: message, field }, { status: 400 });
const conflict = (message: string, code: string) => NextResponse.json({ error: message, code }, { status: 409 });

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireSuperAdmin();
    if (!auth.ok) return auth.response;
    const { id } = await params;
    if (!isOid(id)) return NextResponse.json({ error: "Report not found" }, { status: 404 });

    const body = await req.json().catch(() => null);
    const action = body?.action as Action;
    if (!ACTIONS.includes(action)) return invalid("action", `action must be one of: ${ACTIONS.join(", ")}`);
    const reason = typeof body?.reason === "string" ? body.reason.trim() : "";
    if (reason.length > REASON_MAX) return invalid("reason", `Keep the reason to ${REASON_MAX} characters`);
    const needsReason = action === "hide" || action === "remove" || action === "done";
    if (needsReason && reason.length < 3) {
      return invalid("reason", action === "done" ? "Say what was done" : "Give a reason. The author is sent it.");
    }

    await connectToDb();
    const report: any = await ContentReport.findById(id).lean();
    if (!report) return NextResponse.json({ error: "Report not found" }, { status: 404 });
    const target = { type: report.target_type as "review" | "business" | "event", id: String(report.target_id) };
    const isReview = target.type === "review";
    if ((action === "hide" || action === "remove" || action === "unhide") && !isReview) {
      return invalid("action", "Only reviews can be hidden or removed here. Block a business from Businesses.");
    }
    if (action === "done" && isReview) return invalid("action", "For a review choose keep, hide or remove");
    if ((action === "keep" || action === "done") && report.status !== "open") return conflict("This report is already closed", "ALREADY_DONE");

    const label = report.snapshot?.title ?? null;
    const of = label ? ` of ${label}` : "";
    const auditTarget = { type: target.type, id: target.id, label: isReview ? (label ? `Review of ${label}` : "Review") : label };

    if (action === "keep" || action === "done") {
      // A review its author has since deleted has nothing to keep: the reports are just closed.
      const gone = isReview && !(await Review.exists({ _id: target.id }));
      const closed = await closeReports(target, auth, action === "keep" && !gone ? "kept" : null, reason || null);
      await recordAudit(auth, {
        area: "content",
        action: action === "keep" ? "report.keep" : "report.done",
        target: auditTarget,
        summary: action === "keep" ? `Kept a reported ${target.type}${isReview ? of : label ? ` (${label})` : ""}` : `Closed a report about a ${target.type}${label ? ` (${label})` : ""}: ${reason}`,
        details: { report_id: id, reports_closed: closed, note: reason || null },
      });
      return NextResponse.json({ data: { action, reports_closed: closed }, message: closed === 1 ? "Report closed" : `${closed} reports closed` });
    }

    // Hide, remove or unhide a review.
    const review: any = await Review.findById(target.id).lean();
    if (!review) return conflict("This review has already been deleted", "REVIEW_GONE");
    const authorId = String(review.user);

    if (action === "hide") {
      if (review.hidden) return conflict("This review is already hidden", "ALREADY_HIDDEN");
      await Review.updateOne({ _id: review._id }, { $set: { hidden: true, hidden_reason: reason, hidden_by: auth.adminId, hidden_at: new Date() } });
      const closed = await closeReports(target, auth, "hidden", reason);
      await refreshBusinessRating(review.business_id);
      const told = await tellAuthor(authorId, "Your review was hidden", `WHA hid your review${of}. It no longer shows on WHA. Reason: ${reason}`, target.id);
      await recordAudit(auth, {
        area: "content",
        action: "review.hide",
        target: auditTarget,
        summary: `Hid a review${of}: ${reason}`,
        details: { report_id: id, reports_closed: closed, author_id: authorId, rating: review.rating, author_told: told },
      });
      return NextResponse.json({ data: { action, reports_closed: closed, author_told: told }, message: "Review hidden" });
    }

    if (action === "remove") {
      await deleteReview(review);
      const closed = await closeReports(target, auth, "removed", reason);
      // Reports already closed keep their outcome; this one records the removal.
      await ContentReport.updateOne({ _id: id }, { $set: { outcome: "removed", admin_note: reason, handled_by: auth.adminId, handled_by_name: auth.name || auth.email || "WHA admin", handled_at: new Date(), status: "done" } });
      const told = await tellAuthor(authorId, "Your review was removed", `WHA removed your review${of}. Reason: ${reason}`, target.id);
      await recordAudit(auth, {
        area: "content",
        action: "review.remove",
        target: auditTarget,
        summary: `Removed a review${of}: ${reason}`,
        details: { report_id: id, reports_closed: closed, author_id: authorId, rating: review.rating, text: String(review.comment ?? "").slice(0, 300), author_told: told },
      });
      return NextResponse.json({ data: { action, reports_closed: closed, author_told: told }, message: "Review removed" });
    }

    // unhide
    if (!review.hidden) return conflict("This review is not hidden", "NOT_HIDDEN");
    await Review.updateOne({ _id: review._id }, { $unset: { hidden: "", hidden_reason: "", hidden_by: "", hidden_at: "" } });
    await refreshBusinessRating(review.business_id);
    // The reports that hid it now say it was kept, with who put it back.
    await ContentReport.updateMany(
      { target_type: "review", target_id: target.id, outcome: "hidden" },
      { $set: { outcome: "kept", admin_note: reason ? `Put back: ${reason}` : "Put back after being hidden", handled_by: auth.adminId, handled_by_name: auth.name || auth.email || "WHA admin", handled_at: new Date() } },
    );
    const closed = await closeReports(target, auth, "kept", reason || null);
    const told = await tellAuthor(authorId, "Your review is showing again", `WHA put your review${of} back. It shows on WHA again.`, target.id);
    await recordAudit(auth, {
      area: "content",
      action: "review.unhide",
      target: auditTarget,
      summary: `Put a hidden review${of} back`,
      details: { report_id: id, reports_closed: closed, author_id: authorId, note: reason || null, author_told: told },
    });
    return NextResponse.json({ data: { action, reports_closed: closed, author_told: told }, message: "Review is showing again" });
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || "Internal Server Error" }, { status: 500 });
  }
}
