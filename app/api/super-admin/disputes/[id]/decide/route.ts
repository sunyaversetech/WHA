import { NextResponse } from "next/server";
import { connectToDb } from "@/lib/db";
import logger from "@/lib/logger";
import { requireSuperAdmin } from "@/server/lib/superAdminAuth";
import { recordAudit } from "@/server/lib/audit";
import { stripeConfigured } from "@/server/lib/stripeClient";
import DisputeCase from "@/server/models/DisputeCase.model";
import { adminCaseDetail, audText, isOid, refundPlan, runRefund, subjectFacts, tellBusiness, tellCustomer } from "@/server/lib/disputes";

// POST: decide a refund request.
//   { decision: "no_refund", note }                                  note required
//   { decision: "full_refund", mode, note? }
//   { decision: "partial_refund", mode, refund_percent | refund_amount, note? }
// mode says what the admin was shown and agreed to:
//   "refund"  the refund is made now by the existing refund function
//             (bookings paid in the app: settleCancelled; ticket orders, full only: refundOrder).
//             A part refund of a booking is a share of what was paid: refund_percent 1-99.
//   "record"  nothing here can make this refund, so only the decision is
//             recorded and the refund has to be made in Stripe or by the
//             business. A part refund names the amount: refund_amount.
// If mode no longer matches what is possible (the booking changed), nothing
// happens and the admin is asked to look again. Refund decisions need the
// "super" role. Chargebacks are decided by the bank, not here.

const DECISIONS = ["full_refund", "partial_refund", "no_refund"] as const;
type Decision = (typeof DECISIONS)[number];
const NOTE_MAX = 500;
// A decision still "in progress" after this long was interrupted and can be retried.
const CLAIM_MS = 2 * 60_000;

const invalid = (field: string, message: string) => NextResponse.json({ error: message, field }, { status: 400 });
const cents = (aud: number) => Math.round(aud * 100);

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireSuperAdmin();
    if (!auth.ok) return auth.response;
    const { id } = await params;
    if (!isOid(id)) return NextResponse.json({ error: "Case not found" }, { status: 404 });

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) return invalid("body", "Send a JSON object");
    const decision = body.decision as Decision;
    if (!DECISIONS.includes(decision)) return invalid("decision", `decision must be one of: ${DECISIONS.join(", ")}`);
    const note = typeof body.note === "string" ? body.note.trim() : "";
    if (note.length > NOTE_MAX) return invalid("note", `Keep the note to ${NOTE_MAX} characters`);
    if (decision === "no_refund" && note.length < 3) return invalid("note", "Give the reason. The customer is sent it.");
    const refunding = decision !== "no_refund";
    const mode = body.mode;
    if (refunding && mode !== "refund" && mode !== "record") return invalid("mode", "mode must be refund or record");
    if (refunding && auth.role !== "super") {
      return NextResponse.json({ error: "Your admin role can’t decide refunds. Ask a super admin.", code: "SUPER_ONLY" }, { status: 403 });
    }

    await connectToDb();
    const c: any = await DisputeCase.findById(id).lean();
    if (!c) return NextResponse.json({ error: "Case not found" }, { status: 404 });
    if (c.kind !== "refund_request") {
      return NextResponse.json({ error: "A chargeback is decided by the bank, not here", code: "NOT_A_REFUND_REQUEST" }, { status: 409 });
    }
    if (c.status === "resolved") return NextResponse.json({ error: "This case is already resolved", code: "CASE_RESOLVED" }, { status: 409 });

    const facts = await subjectFacts(c.subject_type ?? null, c.subject_id ?? null);
    const plans = refundPlan(facts);
    const plan = decision === "partial_refund" ? plans.partial : plans.full;

    // What goes back, and how.
    let sharePercent = 100;
    let decidedAmount: number | null = null;
    if (refunding) {
      if ((mode === "refund") !== plan.auto) {
        return NextResponse.json(
          { error: "The booking or order has changed since you opened this case. Close it, open it again and check what can be refunded.", code: "PLAN_CHANGED" },
          { status: 409 },
        );
      }
      if (plan.auto && !stripeConfigured()) {
        return NextResponse.json({ error: "Payments are not set up on this server, so refunds can’t be made", code: "PAYMENTS_UNAVAILABLE" }, { status: 503 });
      }
      if (decision === "full_refund") {
        decidedAmount = plan.auto ? plan.paid : Number(c.amount) || 0;
      } else if (plan.auto) {
        const pct = body.refund_percent;
        if (typeof pct !== "number" || !Number.isInteger(pct) || pct < 1 || pct > 99) {
          return invalid("refund_percent", "refund_percent must be a whole number from 1 to 99");
        }
        sharePercent = pct;
        // The same sum the refund function does.
        decidedAmount = Math.floor((cents(plan.paid) * pct) / 100) / 100;
      } else {
        const amt = body.refund_amount;
        if (typeof amt !== "number" || !Number.isFinite(amt) || amt <= 0 || Math.abs(amt * 100 - cents(amt)) > 1e-6) {
          return invalid("refund_amount", "refund_amount must be an amount in dollars and cents above zero");
        }
        if (Number(c.amount) > 0 && cents(amt) >= cents(Number(c.amount))) {
          return invalid("refund_amount", `A part refund must be less than ${audText(Number(c.amount))}`);
        }
        decidedAmount = cents(amt) / 100;
      }
    }

    // Claim the case, so two admins (or a double click) can't both refund.
    const now = new Date();
    const claimed = await DisputeCase.updateOne(
      { _id: id, status: { $ne: "resolved" }, $or: [{ deciding_at: null }, { deciding_at: { $lt: new Date(now.getTime() - CLAIM_MS) } }] },
      { $set: { deciding_at: now } },
    );
    if (!claimed.modifiedCount) {
      return NextResponse.json({ error: "Someone else is deciding this case right now. Try again in a moment.", code: "BUSY" }, { status: 409 });
    }

    const who = auth.name || auth.email || "An admin";
    let refundAmount: number | null = null;
    let pointsReturned = 0;
    let outcome: "refunded" | "manual" | "none" = "none";
    let detail: string | null = null;

    if (refunding && plan.auto && facts) {
      const run = await runRefund(facts, sharePercent);
      if (!run.ok) {
        // Not resolved: the admin has to see this and act.
        await DisputeCase.updateOne(
          { _id: id },
          {
            $set: { deciding_at: null },
            $push: { messages: { from: "system", to: "internal", text: `${who} tried a ${decision === "full_refund" ? "full" : "part"} refund and it did not go through: ${run.error}`, at: new Date() } },
          },
        );
        logger.error({ case: id, admin: auth.adminId, error: run.error }, "Dispute refund did not go through");
        await recordAudit(auth, {
          area: "money",
          action: "dispute.refund_failed",
          target: { type: "dispute", id, label: c.case_number },
          summary: `Tried a refund on ${c.case_number} and it did not go through`,
          details: { decision, share_percent: sharePercent, error: run.error },
        });
        return NextResponse.json(
          {
            error: `The refund didn’t go through: ${run.error}. The case is still open. Check the payment in Stripe: the refund may have to be made there.`,
            code: "REFUND_FAILED",
          },
          { status: 502 },
        );
      }
      outcome = "refunded";
      refundAmount = run.amount;
      pointsReturned = run.points_returned;
      detail = run.detail;
    } else if (refunding && !plan.auto) {
      outcome = "manual";
      detail = plan.why;
    }

    const kindText = decision === "full_refund" ? "a full refund" : decision === "partial_refund" ? "a part refund" : "no refund";
    const sent = outcome === "refunded" ? `${audText(refundAmount ?? 0)} was sent back to the card${pointsReturned > 0 ? ` and ${pointsReturned.toLocaleString("en-AU")} points were returned` : ""}.` : "";
    // On the case for everyone who can read it (the customer included).
    const publicLine =
      decision === "no_refund"
        ? `WHA decided not to refund this. Reason: ${note}`
        : outcome === "refunded"
          ? `WHA decided on ${kindText}. ${sent} It can take 5–10 days to reach the card.${note ? ` Note: ${note}` : ""}`
          : `WHA decided on ${kindText}${decision === "partial_refund" && decidedAmount ? ` of ${audText(decidedAmount)}` : ""}. It is paid back separately, not through this request.${note ? ` Note: ${note}` : ""}`;

    const messages: Record<string, unknown>[] = [{ from: "system", to: null, author_name: who, text: publicLine, at: new Date() }];
    if (outcome === "manual" && detail) {
      messages.push({ from: "system", to: "internal", text: `No money was moved from here. ${detail}`, at: new Date() });
    }

    const after: any = await DisputeCase.findByIdAndUpdate(
      id,
      {
        $set: {
          status: "resolved",
          waiting_on: null,
          decision,
          decided_by: auth.adminId,
          decided_by_name: who,
          decided_at: new Date(),
          decided_amount: decidedAmount,
          refund_amount: refundAmount,
          refund_outcome: outcome,
          refund_detail: detail,
          decision_note: note || null,
          resolved_at: new Date(),
          deciding_at: null,
        },
        $unset: { open_key: "" },
        $push: { messages: { $each: messages } },
      },
      { returnDocument: "after" },
    ).lean();

    await tellCustomer(after, `Your refund request ${after.case_number} was decided`, publicLine);
    await tellBusiness(
      after,
      `Refund request ${after.case_number} was decided`,
      decision === "no_refund"
        ? "WHA looked at a customer’s refund request and decided on no refund."
        : outcome === "refunded"
          ? `WHA decided on ${kindText} for a customer. ${sent}`
          : `WHA decided on ${kindText} for a customer${decidedAmount ? ` (${audText(decidedAmount)})` : ""}. It has not been paid back yet.`,
    );

    await recordAudit(auth, {
      area: "money",
      action: "dispute.decide",
      target: { type: "dispute", id, label: after.case_number },
      summary:
        decision === "no_refund"
          ? `Decided no refund on ${after.case_number}`
          : outcome === "refunded"
            ? `Decided ${kindText} on ${after.case_number}: ${audText(refundAmount ?? 0)} sent back`
            : `Decided ${kindText} on ${after.case_number}; the refund has to be made outside the console`,
      details: {
        decision,
        outcome,
        decided_amount: decidedAmount,
        refund_amount: refundAmount,
        points_returned: pointsReturned,
        share_percent: refunding && plan.auto ? sharePercent : null,
        via: refunding && plan.auto ? plan.via : null,
        subject: c.subject_type ? { type: c.subject_type, id: c.subject_id } : null,
        note: note || null,
      },
    });

    return NextResponse.json({
      data: await adminCaseDetail(after, auth.role),
      message:
        decision === "no_refund"
          ? "Decision recorded: no refund"
          : outcome === "refunded"
            ? `Refund made: ${audText(refundAmount ?? 0)}`
            : "Decision recorded. No money was moved from here.",
    });
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || "Internal Server Error" }, { status: 500 });
  }
}
