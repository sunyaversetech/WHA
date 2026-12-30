"use client";

// "Add a special rate": pick one business, set the WHA fee it pays instead of
// the default, say why, and optionally when it starts and ends. Nothing is
// saved until the admin confirms the summary.

import { useEffect, useState } from "react";
import { Drawer } from "../console/Drawer";
import { Btn, Field, Notice, Pill, inputCls, focusRing } from "../console/ui";
import { cn } from "@/lib/utils";
import { dayLabel, findBusinesses, useAddRate, type BusinessMatch } from "./api";

// Same limits as POST /api/super-admin/fees/overrides.
const MAX_PERCENT = 20;
const REASON_MIN = 3;
const REASON_MAX = 300;

/** Today's date in Sydney, YYYY-MM-DD. */
function sydneyToday(): string {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Sydney", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const get = (t: string) => p.find((x) => x.type === t)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

export default function AddRateDrawer({ open, onClose, defaultPercent }: { open: boolean; onClose: () => void; defaultPercent: number }) {
  const [q, setQ] = useState("");
  const [matches, setMatches] = useState<BusinessMatch[] | null>(null);
  const [finding, setFinding] = useState(false);
  const [findError, setFindError] = useState<string | null>(null);
  const [business, setBusiness] = useState<BusinessMatch | null>(null);
  const [percentText, setPercentText] = useState("");
  const [reason, setReason] = useState("");
  const [startsOn, setStartsOn] = useState("");
  const [endsOn, setEndsOn] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const add = useAddRate();
  const today = sydneyToday();

  // Look up businesses after a pause in typing.
  useEffect(() => {
    const term = q.trim();
    if (business || term.length < 2) return;
    let stale = false;
    const t = setTimeout(async () => {
      setFinding(true);
      setFindError(null);
      try {
        const found = await findBusinesses(term);
        if (!stale) setMatches(found);
      } catch (err) {
        if (!stale) setFindError(err instanceof Error ? err.message : "We couldn’t search businesses.");
      } finally {
        if (!stale) setFinding(false);
      }
    }, 350);
    return () => {
      stale = true;
      clearTimeout(t);
    };
  }, [q, business]);

  const percent = /^\d{1,2}(\.\d{1,2})?$/.test(percentText.trim()) ? Number(percentText.trim()) : NaN;
  const why = reason.trim();
  const problem = !business
    ? null
    : Number.isNaN(percent)
      ? "Enter the rate as a percent, such as 3 or 2.5."
      : percent > MAX_PERCENT
        ? `The rate can be at most ${MAX_PERCENT}%.`
        : startsOn && startsOn < today
          ? "The start date can’t be in the past."
          : endsOn && endsOn < (startsOn || today)
            ? "The end date must be on or after the start date."
            : why.length < REASON_MIN
              ? "Say why this business gets a special rate."
              : null;
  const ready = !!business && !problem;

  function submit() {
    if (!business || !ready) return;
    add.mutate(
      {
        business_id: business.id,
        // Percent to a fraction in whole basis points: 2.5 → 0.025.
        rate: Math.round(percent * 100) / 10000,
        reason: why,
        ...(startsOn && startsOn > today ? { starts_on: startsOn } : {}),
        ...(endsOn ? { ends_on: endsOn } : {}),
      },
      {
        onSuccess: (res) => {
          setDone(`${res.data.business_name || "The business"} now has a special rate of ${res.data.rate_percent}%.`);
          setConfirming(false);
          setBusiness(null);
          setQ("");
          setMatches(null);
          setPercentText("");
          setReason("");
          setStartsOn("");
          setEndsOn("");
        },
        // Back to the form, where the route's message is shown.
        onError: () => setConfirming(false),
      },
    );
  }

  const footer = !business ? (
    <Btn onClick={onClose}>{done ? "Done" : "Cancel"}</Btn>
  ) : confirming ? (
    <>
      <Btn onClick={() => setConfirming(false)} disabled={add.isPending}>
        Back
      </Btn>
      <Btn variant="primary" loading={add.isPending} onClick={submit}>
        Set {percent}% rate
      </Btn>
    </>
  ) : (
    <>
      <Btn onClick={onClose}>Cancel</Btn>
      <Btn variant="primary" disabled={!ready} onClick={() => setConfirming(true)}>
        Review
      </Btn>
    </>
  );

  return (
    <Drawer open={open} onClose={onClose} title="Add a special rate" subtitle={`A WHA fee for one business that replaces the default ${defaultPercent}%`} footer={footer}>
      {done ? <Notice tone="green">{done}</Notice> : null}

      {!business ? (
        <>
          <Field label="Business" hint="Type part of the business name, or paste its ID.">
            <input type="search" autoComplete="off" value={q} onChange={(e) => setQ(e.target.value)} className={inputCls} />
          </Field>
          {findError ? (
            <p role="alert" className="m-0 text-[13px] font-semibold text-[#B42318]">
              {findError}
            </p>
          ) : null}
          {q.trim().length >= 2 ? (
            finding && !matches ? (
              <p className="m-0 text-[13px] text-wha-muted">Searching…</p>
            ) : matches && matches.length === 0 ? (
              <p className="m-0 text-[13px] text-wha-muted">No business matches that.</p>
            ) : matches ? (
              <ul className="m-0 flex list-none flex-col gap-2 p-0" aria-label="Matching businesses">
                {matches.map((m) => (
                  <li key={m.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setBusiness(m);
                        setDone(null);
                        add.reset();
                      }}
                      className={cn("flex w-full items-center gap-3 rounded-xl border border-[#E8EDF5] p-3 text-left hover:bg-[#F7F9FE]", focusRing)}>
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="truncate text-sm font-semibold text-wha-navy">{m.name || "Unnamed business"}</span>
                        <span className="truncate text-xs text-wha-muted">{[m.city, m.status ? m.status.replace("_", " ") : null].filter(Boolean).join(" · ") || m.id}</span>
                      </span>
                      <Pill tone={m.has_special_rate ? "amber" : "grey"}>{m.has_special_rate ? `Special ${m.current_fee_percent}%` : `Pays ${m.current_fee_percent}%`}</Pill>
                    </button>
                  </li>
                ))}
              </ul>
            ) : null
          ) : null}
        </>
      ) : (
        <>
          <div className="flex items-center gap-3 rounded-xl border border-[#E8EDF5] p-3">
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate text-sm font-semibold">{business.name || "Unnamed business"}</span>
              <span className="truncate text-xs text-wha-muted">
                Pays {business.current_fee_percent}% now{business.has_special_rate ? " (a special rate)" : ""}
              </span>
            </span>
            {!confirming ? (
              <Btn size="sm" variant="ghost" onClick={() => setBusiness(null)}>
                Change
              </Btn>
            ) : null}
          </div>

          {business.has_special_rate && !confirming ? (
            <Notice tone="amber">This business already has a special rate. A second one is refused if its days overlap: end the current one first, or start this one after it ends.</Notice>
          ) : null}

          {confirming ? (
            <Notice tone="amber">
              Charge {business.name || "this business"} a WHA fee of {percent}% instead of {defaultPercent}%,{" "}
              {startsOn && startsOn > today ? `from ${dayLabel(startsOn)}` : "starting now"}
              {endsOn ? ` until the end of ${dayLabel(endsOn)}` : " with no end date"}? It applies to every payout made while the rate is in force.
              Reason: “{why}”. This is recorded under your name.
            </Notice>
          ) : (
            <>
              <Field label="WHA fee for this business (%)" hint={`From 0 to ${MAX_PERCENT}, with up to two decimal places. The default is ${defaultPercent}%.`}>
                <input inputMode="decimal" autoComplete="off" value={percentText} onChange={(e) => setPercentText(e.target.value.replace(/[^\d.]/g, ""))} className={cn(inputCls, "max-w-[160px]")} />
              </Field>
              <Field label="Why" hint="For example: launch partner, three months at a lower rate. Admins see this; the business doesn’t.">
                <textarea rows={3} maxLength={REASON_MAX} value={reason} onChange={(e) => setReason(e.target.value)} className={inputCls} />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Starts (optional)" hint="Empty: starts now.">
                  <input type="date" min={today} value={startsOn} onChange={(e) => setStartsOn(e.target.value)} className={inputCls} />
                </Field>
                <Field label="Last day (optional)" hint="Empty: no end date.">
                  <input type="date" min={startsOn || today} value={endsOn} onChange={(e) => setEndsOn(e.target.value)} className={inputCls} />
                </Field>
              </div>
              <p className="m-0 text-[13px] leading-5 text-wha-muted">
                Payouts go out on Mondays. The rate in force when a payout is made applies to everything in that payout. Dates are Sydney time.
              </p>
              {problem && (percentText || why || startsOn || endsOn) ? <p className="m-0 text-[13px] text-wha-ink-2">{problem}</p> : null}
              {add.isError ? (
                <p role="alert" className="m-0 text-[13px] font-semibold text-[#B42318]">
                  {add.error instanceof Error ? add.error.message : "The special rate wasn’t saved."}
                </p>
              ) : null}
            </>
          )}
        </>
      )}
    </Drawer>
  );
}
