"use client";

// "Report" on a review, for signed-in people: pick a reason, add a note if
// they want, and it goes to WHA (POST /api/reports). Quiet by design: a small
// text button that opens a short form under the review.

import { useId, useState } from "react";
import { Flag, Loader2 } from "lucide-react";

const REASONS = [
  { value: "spam", label: "Spam or advertising" },
  { value: "offensive", label: "Offensive or abusive" },
  { value: "fake", label: "Fake or not a real customer" },
  { value: "wrong_info", label: "Wrong information" },
  { value: "other", label: "Something else" },
] as const;
type Reason = (typeof REASONS)[number]["value"];

const NOTE_MAX = 500;

export default function ReportReview({ reviewId }: { reviewId: string }) {
  const formId = useId();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<Reason | "">("");
  const [note, setNote] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const needsNote = reason === "other" && note.trim().length < 3;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!reason || needsNote || sending) return;
    setSending(true);
    setError(null);
    try {
      const res = await fetch("/api/reports", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ target_type: "review", target_id: reviewId, reason, ...(note.trim() ? { note: note.trim() } : {}) }),
      });
      const json = await res.json().catch(() => null);
      if (res.status === 409) {
        setDone("You have already reported this review. We’ll take a look.");
      } else if (!res.ok) {
        setError((json && typeof json.error === "string" && json.error) || "We couldn’t send your report. Try again.");
      } else {
        setDone("Thanks. Your report has been sent to WHA.");
      }
    } catch {
      setError("We couldn’t send your report. Check your connection and try again.");
    } finally {
      setSending(false);
    }
  }

  if (done) {
    return (
      <p role="status" className="mt-2 text-xs text-slate-600">
        {done}
      </p>
    );
  }

  return (
    <div className="mt-2">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={formId}
        onClick={() => setOpen((o) => !o)}
        className="inline-flex items-center gap-1 rounded text-xs font-medium text-slate-500 hover:text-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600">
        <Flag aria-hidden="true" size={12} />
        {open ? "Cancel report" : "Report"}
        <span className="sr-only"> this review</span>
      </button>

      {open ? (
        <form id={formId} onSubmit={submit} className="mt-2 flex flex-col gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
          <label className="flex flex-col gap-1 text-xs font-medium text-slate-700">
            What’s wrong with this review?
            <select
              value={reason}
              onChange={(e) => setReason(e.target.value as Reason | "")}
              required
              className="h-9 rounded-lg border border-slate-300 bg-white px-2 text-sm text-slate-900 focus-visible:outline-2 focus-visible:outline-blue-600">
              <option value="">Choose a reason</option>
              {REASONS.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs font-medium text-slate-700">
            {reason === "other" ? "Tell us more" : "Anything to add? (optional)"}
            <textarea
              rows={2}
              maxLength={NOTE_MAX}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-900 focus-visible:outline-2 focus-visible:outline-blue-600"
            />
          </label>
          {error ? (
            <p role="alert" className="m-0 text-xs font-medium text-red-700">
              {error}
            </p>
          ) : null}
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={!reason || needsNote || sending}
              className="inline-flex h-8 items-center gap-1.5 rounded-full bg-slate-900 px-3.5 text-xs font-semibold text-white hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600">
              {sending ? <Loader2 aria-hidden="true" size={13} className="animate-spin" /> : null}
              Send report
            </button>
          </div>
        </form>
      ) : null}
    </div>
  );
}
