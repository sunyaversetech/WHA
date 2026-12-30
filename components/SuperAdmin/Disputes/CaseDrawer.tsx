"use client";

// One case: what it is about, the conversation, writing to the customer or
// the business, who it is waiting on, and the decision. A refund is only made
// from here when the booking or order's own refund function can do it; the
// drawer says which it will be before the admin confirms.

import { useState } from "react";
import Link from "next/link";
import { ExternalLink } from "lucide-react";
import { shortDate } from "../console/format";
import { Drawer } from "../console/Drawer";
import { Btn, ChoiceChips, ErrorState, Field, KV, LoadingState, Notice, Pill, SectionLabel, focusRing, inputCls, type Tone } from "../console/ui";
import { cn } from "@/lib/utils";
import {
  aud,
  useCase,
  useDecide,
  useSendMessage,
  useSetStatus,
  type BookingFacts,
  type CaseDetail,
  type CaseMessage,
  type DecideBody,
  type Decision,
  type RefundPlan,
  type TicketFacts,
} from "./api";

const MESSAGE_MAX = 1000;
const NOTE_MAX = 500;

const STATUS: Record<CaseDetail["status"], { label: string; tone: Tone }> = {
  open: { label: "Open", tone: "amber" },
  waiting: { label: "Waiting", tone: "blue" },
  resolved: { label: "Resolved", tone: "green" },
};

const BOOKING_STATUS: Record<string, string> = {
  pending: "Pending",
  confirmed: "Confirmed",
  rescheduled: "Rescheduled",
  arrived: "Checked in",
  completed: "Completed",
  cancelled: "Cancelled",
  no_show: "No-show",
  refunded: "Refunded",
};
const PAYMENT_STATUS: Record<string, string> = {
  unpaid: "Not paid",
  pending: "Payment pending",
  authorized: "Card held, not charged",
  paid: "Paid",
  partially_refunded: "Partly refunded",
  refunded: "Refunded",
  failed: "Payment failed",
};
const TICKET_STATUS: Record<string, string> = { pending: "Not scanned", verified: "Checked in", refunded: "Refunded" };

const words = (s: string | null | undefined) => (s ? s.replace(/_/g, " ") : "—");

function dateTime(d: string | null): string {
  if (!d) return "—";
  return new Date(d).toLocaleString("en-AU", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
}

function BookingFactsList({ f }: { f: BookingFacts }) {
  return (
    <div>
      <KV k="Booking">{f.ref} · {f.title}</KV>
      <KV k="When">{dateTime(f.when)}</KV>
      <KV k="Status">{BOOKING_STATUS[f.status] ?? words(f.status)}</KV>
      <KV k="Price">{aud(f.price)}</KV>
      <KV k="Payment">
        {f.paid_in_app ? `${PAYMENT_STATUS[f.payment_status] ?? words(f.payment_status)} · ${aud(f.amount_paid)} by card in the app` : f.payment_intent_id ? "Paid by an older website checkout" : "Pay at the venue (not through WHA)"}
      </KV>
      {f.due_at_venue > 0 ? <KV k="Due at the venue">{aud(f.due_at_venue)}</KV> : null}
      {f.points_used > 0 ? <KV k="Points used">{f.points_used.toLocaleString("en-AU")}</KV> : null}
      {f.cancelled_by ? <KV k="Cancelled by">{words(f.cancelled_by)}{f.cancel_fee > 0 ? ` · ${aud(f.cancel_fee)} fee kept` : ""}</KV> : null}
      {f.settled_at ? (
        <KV k="Already sent back">
          {aud(f.refunded)}
          {f.points_returned > 0 ? ` and ${f.points_returned.toLocaleString("en-AU")} points` : ""} on {shortDate(f.settled_at)}
        </KV>
      ) : null}
      {f.refund_error ? <KV k="Refund error">{f.refund_error}</KV> : null}
      <KV k="Paid out to business">{f.paid_out ? "Yes, in a weekly payout" : "Not yet"}</KV>
    </div>
  );
}

function TicketFactsList({ f }: { f: TicketFacts }) {
  return (
    <div>
      <KV k="Order">{f.ref} · {f.title}</KV>
      <KV k="Event date">{dateTime(f.when)}</KV>
      <KV k="Tickets">{f.tickets} · {f.checked_in} checked in</KV>
      <KV k="Status">{TICKET_STATUS[f.status] ?? words(f.status)}</KV>
      <KV k="Paid">{aud(f.total)} ({aud(f.ticket_total)} tickets, {aud(f.fees)} fees)</KV>
      {f.points_used > 0 ? <KV k="Points used">{f.points_used.toLocaleString("en-AU")}</KV> : null}
      {f.refunded > 0 ? <KV k="Already refunded">{aud(f.refunded)}</KV> : null}
      {f.refund_error ? <KV k="Refund error">{f.refund_error}</KV> : null}
      <KV k="Paid out to business">{f.paid_out ? "Yes, in a weekly payout" : "Not yet"}</KV>
    </div>
  );
}

function who(m: CaseMessage): string {
  if (m.from === "customer") return m.author_name || "Customer";
  if (m.from === "business") return m.author_name || "Business";
  if (m.from === "system") return "WHA system";
  const name = m.author_name || "WHA admin";
  return m.to === "internal" ? `${name} · note for admins` : `${name} · to the ${m.to ?? "customer"}`;
}

function Conversation({ messages }: { messages: CaseMessage[] }) {
  if (!messages.length) return <p className="m-0 text-sm text-wha-muted">No messages yet.</p>;
  return (
    <ol className="m-0 flex list-none flex-col gap-2.5 p-0">
      {messages.map((m) => (
        <li
          key={m.id}
          className={cn(
            "rounded-xl border px-3.5 py-2.5",
            m.from === "customer" ? "border-[#E8EDF5] bg-white" : m.from === "system" || m.to === "internal" ? "border-dashed border-wha-line-2 bg-[#F7F9FE]" : "border-transparent bg-wha-ice-2",
          )}>
          <div className="flex flex-wrap items-baseline gap-x-2 text-xs text-wha-muted">
            <span className="font-semibold text-wha-navy">{who(m)}</span>
            <span>{dateTime(m.at)}</span>
          </div>
          <p className="m-0 mt-1 whitespace-pre-wrap break-words text-sm text-[#253247]">{m.text}</p>
        </li>
      ))}
    </ol>
  );
}

const errText = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);

function ErrorLine({ children }: { children: React.ReactNode }) {
  return (
    <p role="alert" className="m-0 text-[13px] font-semibold text-[#B42318]">
      {children}
    </p>
  );
}

// ── Writing on the case ────────────────────────────────────────────────────

type To = "customer" | "business" | "internal";

function MessageBox({ c }: { c: CaseDetail }) {
  const send = useSendMessage(c.id);
  const options: { value: To; label: string }[] = [
    ...(c.customer ? [{ value: "customer" as const, label: "Customer" }] : []),
    ...(c.business ? [{ value: "business" as const, label: "Business" }] : []),
    { value: "internal", label: "Note for admins" },
  ];
  const [to, setTo] = useState<To>(options[0].value);
  const [text, setText] = useState("");
  const [sent, setSent] = useState<string | null>(null);

  return (
    <div className="flex flex-col gap-3">
      <ChoiceChips<To> label="Write to" options={options} value={to} onChange={setTo} />
      <Field
        label={to === "internal" ? "Note" : "Message"}
        hint={
          to === "customer"
            ? "Goes on the case and to the customer’s WHA notifications."
            : to === "business"
              ? "Goes to the business’s WHA notifications. The business can’t reply on the case yet; the customer doesn’t see it."
              : "Only admins see this."
        }>
        <textarea
          rows={3}
          maxLength={MESSAGE_MAX}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setSent(null);
          }}
          className={inputCls}
        />
      </Field>
      {send.isError ? <ErrorLine>{errText(send.error, "The message wasn’t sent.")}</ErrorLine> : null}
      {sent ? <Notice tone="green">{sent}</Notice> : null}
      <div className="flex justify-end">
        <Btn
          variant="primary"
          size="sm"
          loading={send.isPending}
          disabled={!text.trim()}
          onClick={() =>
            send.mutate(
              { text: text.trim(), to },
              {
                onSuccess: (res) => {
                  setText("");
                  setSent(
                    to === "internal"
                      ? "Note added."
                      : res.delivered === false
                        ? "Saved on the case, but the notification could not be delivered."
                        : "Message sent.",
                  );
                },
              },
            )
          }>
          {to === "internal" ? "Add note" : "Send"}
        </Btn>
      </div>
    </div>
  );
}

function WaitingButtons({ c }: { c: CaseDetail }) {
  const set = useSetStatus(c.id);
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        {c.customer && !(c.status === "waiting" && c.waiting_on === "customer") ? (
          <Btn size="sm" disabled={set.isPending} onClick={() => set.mutate({ status: "waiting", waiting_on: "customer" })}>
            Waiting on customer
          </Btn>
        ) : null}
        {c.business && !(c.status === "waiting" && c.waiting_on === "business") ? (
          <Btn size="sm" disabled={set.isPending} onClick={() => set.mutate({ status: "waiting", waiting_on: "business" })}>
            Waiting on business
          </Btn>
        ) : null}
        {c.status === "waiting" ? (
          <Btn size="sm" disabled={set.isPending} onClick={() => set.mutate({ status: "open" })}>
            Back to open
          </Btn>
        ) : null}
      </div>
      {set.isError ? <ErrorLine>{errText(set.error, "The case wasn’t updated.")}</ErrorLine> : null}
    </div>
  );
}

// ── Deciding a refund request ──────────────────────────────────────────────

function DecideBox({ c, refund }: { c: CaseDetail; refund: NonNullable<CaseDetail["refund"]> }) {
  const decide = useDecide(c.id);
  const [decision, setDecision] = useState<Decision | null>(null);
  const [amountText, setAmountText] = useState("");
  const [note, setNote] = useState("");
  const [confirming, setConfirming] = useState(false);

  const plan: RefundPlan | null = decision === "full_refund" ? refund.full : decision === "partial_refund" ? refund.partial : null;
  const refunding = decision === "full_refund" || decision === "partial_refund";
  const blockedByRole = refunding && !refund.role_can_refund;
  const why = note.trim();

  // A part refund made here is a share of what was paid; one only recorded names an amount.
  const percent = /^\d{1,2}$/.test(amountText.trim()) ? Number(amountText.trim()) : NaN;
  const amount = /^\d+(\.\d{1,2})?$/.test(amountText.trim()) ? Number(amountText.trim()) : NaN;
  const partPaid = plan?.auto ? plan.paid : 0;
  const partAmount = plan?.auto ? Math.floor((Math.round(partPaid * 100) * percent) / 100) / 100 : amount;

  const problem = !decision
    ? "Choose a decision."
    : blockedByRole
      ? "Your admin role can’t decide refunds. Ask a super admin."
      : decision === "no_refund"
        ? why.length < 3
          ? "Give the reason. The customer is sent it."
          : null
        : decision === "partial_refund"
          ? plan?.auto
            ? !(percent >= 1 && percent <= 99)
              ? "Enter a whole number from 1 to 99."
              : null
            : !(amount > 0)
              ? "Enter the amount in dollars."
              : c.amount > 0 && amount >= c.amount
                ? `A part refund must be less than ${aud(c.amount)}.`
                : null
          : null;

  function body(): DecideBody | null {
    if (decision === "no_refund") return { decision, note: why };
    if (!plan) return null;
    const extra = why ? { note: why } : {};
    if (decision === "full_refund") return { decision, mode: plan.auto ? "refund" : "record", ...extra };
    if (decision === "partial_refund") {
      return plan.auto ? { decision, mode: "refund", refund_percent: percent, ...extra } : { decision, mode: "record", refund_amount: amount, ...extra };
    }
    return null;
  }

  const summary =
    decision === "no_refund"
      ? `Close ${c.case_number} with no refund? The customer and the business are told, and the customer is sent your reason.`
      : plan?.auto
        ? decision === "full_refund"
          ? `Refund ${aud(plan.paid)} to the customer’s card now${plan.via === "refundOrder" ? " and cancel the order’s tickets" : ""}? Points they used are given back. This can’t be undone.`
          : `Refund ${percent}% of what was paid (${aud(partAmount)}) to the customer’s card now? The same share of any points they used is given back. This can’t be undone, and the booking can’t be refunded again from here.`
        : `Record a ${decision === "full_refund" ? "full" : "part"} refund${decision === "partial_refund" ? ` of ${aud(amount)}` : ""} as the decision? No money is moved from here: you still have to make the refund yourself.`;

  return (
    <div className="flex flex-col gap-3">
      {confirming ? (
        <>
          <Notice tone={decision === "no_refund" ? "blue" : "amber"}>{summary}</Notice>
          {decide.isError ? <ErrorLine>{errText(decide.error, "The decision wasn’t saved.")}</ErrorLine> : null}
          <div className="flex justify-end gap-2">
            <Btn size="sm" disabled={decide.isPending} onClick={() => setConfirming(false)}>
              Back
            </Btn>
            <Btn
              size="sm"
              variant={refunding && plan?.auto ? "danger" : "primary"}
              loading={decide.isPending}
              onClick={() => {
                const b = body();
                if (b) decide.mutate(b, { onError: () => setConfirming(false) });
              }}>
              {decision === "no_refund" ? "Confirm no refund" : plan?.auto ? "Refund now" : "Record decision"}
            </Btn>
          </div>
        </>
      ) : (
        <>
          <ChoiceChips<Decision>
            label="Decision"
            options={[
              { value: "full_refund", label: "Full refund" },
              { value: "partial_refund", label: "Part refund" },
              { value: "no_refund", label: "No refund" },
            ]}
            value={decision}
            onChange={(d) => {
              setDecision(d);
              setAmountText("");
              decide.reset();
            }}
          />
          {plan && !plan.auto ? (
            <Notice tone="amber">
              This refund can’t be made from here. {plan.why} Deciding it only records the decision and tells the customer and the business.
            </Notice>
          ) : null}
          {plan?.auto ? (
            <Notice>
              {decision === "full_refund"
                ? `${aud(plan.paid)} goes back to the customer’s card when you confirm.`
                : "The refund goes back to the customer’s card when you confirm. A booking can only be refunded once from here."}
              {c.facts?.paid_out ? " The business has already been paid out for this, so WHA covers the refund unless you settle it with the business." : ""}
            </Notice>
          ) : null}
          {decision === "partial_refund" ? (
            plan?.auto ? (
              <Field label="Share to refund (%)" hint={percent >= 1 && percent <= 99 ? `${aud(partAmount)} of the ${aud(partPaid)} paid` : `Of the ${aud(partPaid)} paid`}>
                <input inputMode="numeric" value={amountText} onChange={(e) => setAmountText(e.target.value.replace(/[^\d]/g, "").slice(0, 2))} className={inputCls} />
              </Field>
            ) : (
              <Field label="Amount decided (A$)" hint="Recorded on the case. Not sent from here.">
                <input inputMode="decimal" value={amountText} onChange={(e) => setAmountText(e.target.value.replace(/[^\d.]/g, ""))} className={inputCls} />
              </Field>
            )
          ) : null}
          {decision ? (
            <Field label={decision === "no_refund" ? "Reason" : "Note (optional)"} hint="The customer is sent this.">
              <textarea rows={3} maxLength={NOTE_MAX} value={note} onChange={(e) => setNote(e.target.value)} className={inputCls} />
            </Field>
          ) : null}
          {decision && problem ? <p className="m-0 text-[13px] text-wha-ink-2">{problem}</p> : null}
          {decide.isError ? <ErrorLine>{errText(decide.error, "The decision wasn’t saved.")}</ErrorLine> : null}
          <div className="flex justify-end">
            <Btn variant="primary" size="sm" disabled={!!problem} onClick={() => setConfirming(true)}>
              Review decision
            </Btn>
          </div>
        </>
      )}
    </div>
  );
}

function Outcome({ o }: { o: NonNullable<CaseDetail["outcome"]> }) {
  return (
    <div>
      <KV k="Decision">{o.label ?? "Closed by the bank without a decision"}</KV>
      {o.decided_by ? <KV k="Decided by">{o.decided_by}</KV> : null}
      <KV k="When">{dateTime(o.decided_at)}</KV>
      {o.refund_outcome === "refunded" && o.refund_amount !== null ? <KV k="Sent back">{aud(o.refund_amount)} to the card</KV> : null}
      {o.refund_outcome === "manual" ? (
        <KV k="Refund">
          Not made from here{o.decided_amount ? ` (${aud(o.decided_amount)} decided)` : ""}. {o.refund_detail}
        </KV>
      ) : null}
      {o.refund_outcome === "refunded" && o.refund_detail ? <KV k="Also">{o.refund_detail}</KV> : null}
      {o.note ? <KV k="Note">{o.note}</KV> : null}
    </div>
  );
}

export default function CaseDrawer({ id, onClose }: { id: string | null; onClose: () => void }) {
  const q = useCase(id);
  const c = q.data;

  return (
    <Drawer
      open={!!id}
      onClose={onClose}
      title={c ? c.case_number : "Case"}
      badge={c ? <Pill tone={STATUS[c.status].tone}>{c.status === "waiting" && c.waiting_on ? `Waiting on ${c.waiting_on}` : STATUS[c.status].label}</Pill> : null}
      subtitle={
        c ? (
          <span>
            {c.kind === "chargeback" ? "Card chargeback" : "Refund request"} · {c.currency === "AUD" ? aud(c.amount) : `${c.amount.toFixed(2)} ${c.currency}`} · opened {shortDate(c.opened_at)}
          </span>
        ) : undefined
      }>
      {q.isPending ? (
        <LoadingState label="Loading the case" />
      ) : q.isError || !c ? (
        <ErrorState onRetry={() => q.refetch()} what="this case" />
      ) : (
        <>
          {c.stripe ? (
            <section className="flex flex-col gap-2">
              <SectionLabel>From the bank</SectionLabel>
              <div>
                <KV k="Bank’s reason">{words(c.stripe.bank_reason)}</KV>
                <KV k="Evidence due">{c.stripe.evidence_due_by ? dateTime(c.stripe.evidence_due_by) : "No date given"}</KV>
                <KV k="Status at Stripe">{words(c.stripe.status)}</KV>
              </div>
              <Notice tone="amber">
                Evidence can’t be sent from here. Respond to the bank in Stripe before the due date; this case updates when the bank decides.
              </Notice>
              <a
                href={c.stripe.dashboard_url}
                target="_blank"
                rel="noreferrer"
                className={cn("inline-flex items-center gap-1.5 self-start rounded text-sm font-semibold text-wha-blue-dark underline-offset-2 hover:underline", focusRing)}>
                Open this dispute in Stripe
                <ExternalLink aria-hidden="true" size={14} />
                <span className="sr-only">(opens in a new tab)</span>
              </a>
            </section>
          ) : null}

          <section className="flex flex-col gap-2">
            <SectionLabel>Who</SectionLabel>
            <div>
              <KV k="Customer">
                {c.customer ? (
                  <>
                    {c.customer.name || "Customer"}
                    {c.customer.email ? ` · ${c.customer.email}` : ""}
                  </>
                ) : (
                  "No WHA account matched"
                )}
              </KV>
              <KV k="Business">
                {c.business ? (
                  <Link href={`/super-admin/businesses?highlight=${c.business.id}`} className={cn("rounded text-wha-blue-dark underline-offset-2 hover:underline", focusRing)}>
                    {c.business.name || "Business"}
                  </Link>
                ) : (
                  "Not matched"
                )}
              </KV>
            </div>
          </section>

          {c.customer_reason ? (
            <section className="flex flex-col gap-2">
              <SectionLabel>What the customer asked</SectionLabel>
              <p className="m-0 whitespace-pre-wrap break-words rounded-xl bg-[#F7F9FE] px-3.5 py-3 text-sm text-[#253247]">{c.customer_reason}</p>
            </section>
          ) : null}

          <section className="flex flex-col gap-2">
            <SectionLabel>{c.subject?.type === "ticket" ? "The ticket order" : "The booking"}</SectionLabel>
            {c.facts ? (
              c.facts.type === "booking" ? (
                <BookingFactsList f={c.facts} />
              ) : (
                <TicketFactsList f={c.facts} />
              )
            ) : (
              <p className="m-0 text-sm text-wha-muted">
                {c.subject ? "This booking or order can’t be found any more." : "This payment doesn’t match a WHA booking or ticket order. Look it up in Stripe."}
              </p>
            )}
          </section>

          {c.outcome ? (
            <section className="flex flex-col gap-2">
              <SectionLabel>Outcome</SectionLabel>
              <Outcome o={c.outcome} />
            </section>
          ) : null}

          <section className="flex flex-col gap-2">
            <SectionLabel>Conversation</SectionLabel>
            <Conversation messages={c.messages} />
          </section>

          <section className="flex flex-col gap-3 rounded-2xl border border-[#E8EDF5] p-4">
            <SectionLabel>Write on this case</SectionLabel>
            <MessageBox c={c} />
          </section>

          {c.status !== "resolved" ? (
            <section className="flex flex-col gap-3 rounded-2xl border border-[#E8EDF5] p-4">
              <SectionLabel>Who is it waiting on</SectionLabel>
              <WaitingButtons c={c} />
            </section>
          ) : null}

          {c.refund ? (
            <section className="flex flex-col gap-3 rounded-2xl border border-[#E8EDF5] p-4">
              <SectionLabel>Decide</SectionLabel>
              <DecideBox c={c} refund={c.refund} />
            </section>
          ) : null}
        </>
      )}
    </Drawer>
  );
}
