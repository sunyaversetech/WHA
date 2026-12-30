"use client";

// One report: what was reported, who wrote it and their history, everyone who
// reported it, and the actions. Hiding or removing a review needs a reason,
// which is sent to its author.

import { useState } from "react";
import Link from "next/link";
import { Star } from "lucide-react";
import { shortDate } from "../console/format";
import { Drawer } from "../console/Drawer";
import { Btn, ErrorState, Field, KV, LoadingState, Notice, Pill, SectionLabel, focusRing, inputCls } from "../console/ui";
import { cn } from "@/lib/utils";
import { REASON_LABEL, statusOf, useReport, useReportAction, type ReportAction, type ReportDetail } from "./api";

const REASON_MAX = 500;
const linkCls = cn("rounded text-wha-blue-dark underline-offset-2 hover:underline", focusRing);

const ACTION_TEXT: Record<ReportAction, { button: string; confirm: string; reasonLabel: string; reasonHint: string; required: boolean; danger?: boolean }> = {
  keep: {
    button: "Keep it",
    confirm: "Keep",
    reasonLabel: "Note (optional)",
    reasonHint: "Only admins see this.",
    required: false,
  },
  hide: {
    button: "Hide review",
    confirm: "Hide review",
    reasonLabel: "Reason",
    reasonHint: "Sent to the author. The review comes off public pages and out of the business’s rating. It can be put back.",
    required: true,
  },
  remove: {
    button: "Remove review",
    confirm: "Remove for good",
    reasonLabel: "Reason",
    reasonHint: "Sent to the author. The review is deleted and can’t be brought back.",
    required: true,
    danger: true,
  },
  unhide: {
    button: "Put review back",
    confirm: "Put it back",
    reasonLabel: "Note (optional)",
    reasonHint: "The author is told their review is showing again.",
    required: false,
  },
  done: {
    button: "Close with a note",
    confirm: "Close report",
    reasonLabel: "What was done",
    reasonHint: "For example: blocked the business, or asked the organiser to fix the date. Only admins see this.",
    required: true,
  },
};

function Stars({ n }: { n: number }) {
  return (
    <span className="inline-flex items-center gap-0.5" role="img" aria-label={`${n} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Star key={i} aria-hidden="true" size={14} className={i <= n ? "fill-[#F5B400] text-[#F5B400]" : "text-[#D5DCE8]"} />
      ))}
    </span>
  );
}

function Actions({ r }: { r: ReportDetail }) {
  const act = useReportAction(r.id);
  const [action, setAction] = useState<ReportAction | null>(null);
  const [reason, setReason] = useState("");
  const [done, setDone] = useState<string | null>(null);

  const isReview = r.content.kind === "review";
  const open = r.status === "open";
  const hidden = r.content.kind === "review" && r.content.hidden;
  const available: ReportAction[] = isReview
    ? r.content.exists
      ? hidden
        ? ["unhide", "remove"]
        : open
          ? ["keep", "hide", "remove"]
          : ["hide", "remove"]
      : open
        ? ["keep"]
        : []
    : open
      ? ["keep", "done"]
      : [];

  if (done) return <Notice tone="green">{done}</Notice>;
  if (!available.length) return <p className="m-0 text-sm text-wha-muted">Nothing more to do on this report.</p>;

  const t = action ? ACTION_TEXT[action] : null;
  const why = reason.trim();
  const ready = !!t && (!t.required || why.length >= 3);

  return (
    <div className="flex flex-col gap-3">
      {!t ? (
        <div className="flex flex-wrap gap-2">
          {available.map((a) => (
            <Btn
              key={a}
              size="sm"
              variant={a === "keep" || a === "unhide" ? "outline" : "ghost"}
              onClick={() => {
                setAction(a);
                setReason("");
                act.reset();
              }}>
              {isReview && !r.content.exists && a === "keep" ? "Close report" : ACTION_TEXT[a].button}
            </Btn>
          ))}
        </div>
      ) : (
        <>
          <Field label={t.reasonLabel} hint={t.reasonHint}>
            <textarea rows={3} maxLength={REASON_MAX} value={reason} onChange={(e) => setReason(e.target.value)} className={inputCls} />
          </Field>
          {r.open_reports > 1 && action !== "unhide" ? (
            <p className="m-0 text-[13px] text-wha-ink-2">This closes all {r.open_reports} open reports of this {isReview ? "review" : "listing"}.</p>
          ) : null}
          {act.isError ? (
            <p role="alert" className="m-0 text-[13px] font-semibold text-[#B42318]">
              {act.error instanceof Error ? act.error.message : "That didn’t go through."}
            </p>
          ) : null}
          <div className="flex justify-end gap-2">
            <Btn size="sm" disabled={act.isPending} onClick={() => setAction(null)}>
              Back
            </Btn>
            <Btn
              size="sm"
              variant={t.danger ? "danger" : "primary"}
              loading={act.isPending}
              disabled={!ready}
              onClick={() =>
                action &&
                act.mutate(
                  { action, ...(why ? { reason: why } : {}) },
                  {
                    onSuccess: (res) =>
                      setDone(
                        res.data.author_told === false
                          ? `${res.message}. The author could not be sent a notification.`
                          : res.data.author_told
                            ? `${res.message}. The author has been told.`
                            : `${res.message}.`,
                      ),
                  },
                )
              }>
              {t.confirm}
            </Btn>
          </div>
        </>
      )}
    </div>
  );
}

export default function ReportDrawer({ id, onClose }: { id: string | null; onClose: () => void }) {
  const q = useReport(id);
  const r = q.data;
  const s = r ? statusOf(r) : null;

  return (
    <Drawer
      open={!!id}
      onClose={onClose}
      title={r ? (r.content.kind === "review" ? "Reported review" : r.content.kind === "business" ? "Reported business" : "Reported event") : "Report"}
      badge={s ? <Pill tone={s.tone}>{s.label}</Pill> : null}
      subtitle={r ? <span>{REASON_LABEL[r.reason] ?? r.reason} · reported {shortDate(r.created_at)}</span> : undefined}>
      {q.isPending ? (
        <LoadingState label="Loading the report" />
      ) : q.isError || !r ? (
        <ErrorState onRetry={() => q.refetch()} what="this report" />
      ) : (
        <>
          <section className="flex flex-col gap-2">
            <SectionLabel>{r.content.kind === "review" ? "The review" : "The listing"}</SectionLabel>
            {r.content.kind === "review" ? (
              <div className="flex flex-col gap-2 rounded-xl bg-[#F7F9FE] px-3.5 py-3">
                <div className="flex flex-wrap items-center gap-2">
                  {r.content.rating !== null ? <Stars n={r.content.rating} /> : null}
                  {r.content.hidden ? <Pill tone="navy">Hidden</Pill> : null}
                  {!r.content.exists ? <Pill>Deleted</Pill> : null}
                  {r.content.written_at ? <span className="text-xs text-wha-muted">written {shortDate(r.content.written_at)}</span> : null}
                </div>
                <p className="m-0 whitespace-pre-wrap break-words text-sm text-[#253247]">{r.content.text ?? "The review text was not kept."}</p>
                {!r.content.exists ? <p className="m-0 text-xs text-wha-muted">This is the review as it was when it was reported.</p> : null}
                {r.content.hidden && r.content.hidden_reason ? <p className="m-0 text-xs text-wha-muted">Hidden because: {r.content.hidden_reason}</p> : null}
              </div>
            ) : (
              <div>
                <KV k={r.content.kind === "business" ? "Business" : "Event"}>
                  {r.content.name ?? "—"}
                  {!r.content.exists ? " (no longer exists)" : ""}
                </KV>
                {r.content.kind === "business" ? <KV k="Blocked">{r.content.blocked ? "Yes" : "No"}</KV> : null}
              </div>
            )}
            <div>
              <KV k="Business">
                {r.business ? (
                  <Link href={`/super-admin/businesses?highlight=${r.business.id}`} className={linkCls}>
                    {r.business.name || "Business"}
                  </Link>
                ) : (
                  "Not found"
                )}
              </KV>
            </div>
            {r.content.kind !== "review" ? (
              <Notice>
                A listing can’t be hidden from here.{" "}
                {r.content.kind === "business" ? (
                  <>
                    To take it down, block it in{" "}
                    <Link href={r.business ? `/super-admin/businesses?highlight=${r.business.id}` : "/super-admin/businesses"} className={linkCls}>
                      Businesses
                    </Link>
                    , then close this report with a note.
                  </>
                ) : (
                  <>
                    Manage it in{" "}
                    <Link href="/super-admin/events" className={linkCls}>
                      Events
                    </Link>
                    , or block its business in{" "}
                    <Link href={r.business ? `/super-admin/businesses?highlight=${r.business.id}` : "/super-admin/businesses"} className={linkCls}>
                      Businesses
                    </Link>
                    , then close this report with a note.
                  </>
                )}
              </Notice>
            ) : null}
          </section>

          {r.content.kind === "review" ? (
            <section className="flex flex-col gap-2">
              <SectionLabel>Who wrote it</SectionLabel>
              {r.author ? (
                <div>
                  <KV k="Author">
                    {r.author.name || "Customer"}
                    {r.author.email ? ` · ${r.author.email}` : ""}
                    {!r.author.account_exists ? " (account deleted)" : r.author.blocked ? " (blocked)" : ""}
                  </KV>
                  <KV k="Completed booking">
                    {r.verified_booking === null ? "Can’t be checked" : r.verified_booking ? "Yes, with this business" : "None found with this business"}
                  </KV>
                  <KV k="Reviews written">{r.author.reviews_total}</KV>
                  <KV k="Hidden now">{r.author.reviews_hidden}</KV>
                  <KV k="Removed by WHA">{r.author.reviews_removed}</KV>
                </div>
              ) : (
                <p className="m-0 text-sm text-wha-muted">The author isn’t recorded for this review.</p>
              )}
              <p className="m-0 text-[13px] text-wha-muted">
                Accounts can’t be suspended from here. To block someone, use{" "}
                <Link href="/super-admin/customers" className={linkCls}>
                  Customers
                </Link>
                .
              </p>
            </section>
          ) : null}

          <section className="flex flex-col gap-2">
            <SectionLabel>{r.reports.length === 1 ? "The report" : `All ${r.reports.length} reports`}</SectionLabel>
            <ul className="m-0 flex list-none flex-col gap-2 p-0">
              {r.reports.map((x) => (
                <li key={x.id} className={cn("rounded-xl border border-[#E8EDF5] px-3.5 py-2.5", x.id === r.id && "border-wha-line-2 bg-[#F7F9FE]")}>
                  <div className="flex flex-wrap items-baseline gap-x-2 text-xs text-wha-muted">
                    <span className="font-semibold text-wha-navy">{x.reporter ? x.reporter.name || x.reporter.email || "Customer" : "Account deleted"}</span>
                    <span>{REASON_LABEL[x.reason] ?? x.reason}</span>
                    <span>{shortDate(x.created_at)}</span>
                  </div>
                  {x.note ? <p className="m-0 mt-1 whitespace-pre-wrap break-words text-sm text-[#253247]">{x.note}</p> : null}
                </li>
              ))}
            </ul>
          </section>

          {r.status === "done" ? (
            <section className="flex flex-col gap-2">
              <SectionLabel>What was decided</SectionLabel>
              <div>
                <KV k="Outcome">{s?.label}</KV>
                {r.handled_by ? <KV k="By">{r.handled_by}</KV> : null}
                {r.handled_at ? <KV k="When">{shortDate(r.handled_at)}</KV> : null}
                {r.admin_note ? <KV k={r.outcome === "hidden" || r.outcome === "removed" ? "Reason" : "Note"}>{r.admin_note}</KV> : null}
              </div>
            </section>
          ) : null}

          <section className="flex flex-col gap-3 rounded-2xl border border-[#E8EDF5] p-4">
            <SectionLabel>Actions</SectionLabel>
            <Actions r={r} />
          </section>
        </>
      )}
    </Drawer>
  );
}
