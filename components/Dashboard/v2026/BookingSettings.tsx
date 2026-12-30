"use client";
// Settings › Bookings (design: settings "Bookings" tab): booking rules,
// cancellation policy and pausing, saved through PATCH
// /api/mobile/v1/businesses/:id (owners and admins).
import { useState, type ReactNode } from "react";
import Link from "next/link";
import { toast } from "sonner";
import {
  useBusinessDetail,
  usePatchBusiness,
  usePauseBookings,
  usePushSettings,
  useSavePushSettings,
  type PushSettings,
} from "./api";
import { pauseActive, pauseText } from "./BizShell";
import { Btn, ChipChoice, Notice } from "./ui";

type Opt<T> = { value: string; label: string; raw: T };
const NOTICE: Opt<number>[] = [
  { value: "0", label: "No notice", raw: 0 },
  { value: "60", label: "1 hour", raw: 60 },
  { value: "120", label: "2 hours", raw: 120 },
  { value: "1440", label: "1 day", raw: 1440 },
];
const AHEAD: Opt<number | null>[] = [
  { value: "14", label: "2 weeks", raw: 14 },
  { value: "28", label: "4 weeks", raw: 28 },
  { value: "60", label: "2 months", raw: 60 },
  { value: "180", label: "6 months", raw: 180 },
  { value: "none", label: "No limit", raw: null },
];
const YESNO: Opt<boolean>[] = [
  { value: "yes", label: "Yes", raw: true },
  { value: "no", label: "No", raw: false },
];
const FREE: Opt<number>[] = [0, 12, 24, 48].map((h) => ({ value: String(h), label: h ? `${h} hours before` : "Any time", raw: h }));
const FEE: Opt<number>[] = [0, 50, 100].map((p) => ({ value: String(p), label: `${p}%`, raw: p }));

const keyOf = <T,>(opts: Opt<T>[], v: T | undefined) => opts.find((o) => o.raw === v)?.value ?? null;
const rawOf = <T,>(opts: Opt<T>[], k: string | null) => opts.find((o) => o.value === k)?.raw;

function Card({ title, sub, children }: { title: string; sub?: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="flex flex-col gap-4 rounded-2xl border border-[#E8EDF5] bg-white p-6">
      <div>
        <h3 className="m-0 font-display text-base font-bold text-wha-navy">{title}</h3>
        {sub ? <p className="m-0 mt-0.5 text-sm text-wha-muted">{sub}</p> : null}
      </div>
      {children}
    </section>
  );
}

// Which alerts also buzz your phone. These are the signed-in person's own
// push settings, the same ones as in the WHA app's settings screen; every
// alert still reaches the notifications list and email is not affected.
const ALERTS: { key: keyof PushSettings; label: string; sub: string }[] = [
  { key: "booking_updates", label: "Booking updates", sub: "New bookings, requests, changes and cancellations" },
  { key: "reminders", label: "Reminders", sub: "Upcoming appointments and events" },
  { key: "messages", label: "Messages", sub: "Messages about a booking" },
];

function PhoneAlerts() {
  const { data, isPending, error } = usePushSettings();
  const save = useSavePushSettings();

  const toggle = (key: keyof PushSettings, on: boolean) =>
    save.mutate(
      { [key]: on },
      { onError: (e: Error) => toast.error(e.message) },
    );

  return (
    <Card title="Alerts on your phone" sub="Which alerts the WHA app also sends to your phone. They always appear in your notifications here, and emails are not affected.">
      {error ? (
        <Notice tone="red">We couldn’t load your alert settings. {(error as Error).message}</Notice>
      ) : isPending || !data ? (
        <span className="block h-32 animate-pulse rounded-xl bg-[#E2E9F5]" />
      ) : (
        <ul className="m-0 flex list-none flex-col p-0">
          {ALERTS.map((a) => {
            const on = data[a.key];
            return (
              <li key={a.key} className="flex items-center gap-4 border-t border-[#EDF0F6] py-3 first:border-t-0 first:pt-0 last:pb-0">
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span id={`alert-${a.key}`} className="text-sm font-semibold text-wha-navy">{a.label}</span>
                  <span className="text-xs text-wha-muted">{a.sub}</span>
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={on}
                  aria-labelledby={`alert-${a.key}`}
                  disabled={save.isPending}
                  onClick={() => toggle(a.key, !on)}
                  className={`relative h-7 w-12 shrink-0 rounded-full border-0 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-wha-blue disabled:opacity-60 ${on ? "bg-wha-navy" : "bg-[#C9D3E3]"}`}>
                  <span
                    aria-hidden="true"
                    className={`absolute top-1 h-5 w-5 rounded-full bg-white transition-[left] ${on ? "left-6" : "left-1"}`}
                  />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

export default function BookingSettings() {
  const { data: biz, isPending } = useBusinessDetail();
  if (isPending || !biz) return <span className="block h-64 animate-pulse rounded-2xl bg-[#E2E9F5]" />;
  if (biz.role === "staff") return <Notice tone="amber">Only owners and admins can change booking settings.</Notice>;
  return <BookingSettingsForm key={JSON.stringify([biz.booking_rules, biz.cancellation_policy])} />;
}

function BookingSettingsForm() {
  const { data: biz } = useBusinessDetail();
  const patch = usePatchBusiness();
  const pause = usePauseBookings();
  const rules = (biz?.booking_rules ?? {}) as Record<string, any>;
  const policy = (biz?.cancellation_policy ?? {}) as Record<string, any>;

  const [notice, setNotice] = useState(keyOf(NOTICE, rules.min_notice_minutes));
  const [ahead, setAhead] = useState(keyOf(AHEAD, rules.book_ahead_days ?? null));
  const [autoConfirm, setAutoConfirm] = useState(keyOf(YESNO, rules.auto_confirm));
  const [pick, setPick] = useState(keyOf(YESNO, rules.customers_pick_member));
  const [walkIns, setWalkIns] = useState(keyOf(YESNO, rules.walk_ins_welcome));
  const [free, setFree] = useState(keyOf(FREE, policy.free_until_hours));
  const [late, setLate] = useState(keyOf(FEE, policy.late_fee_percent));
  const [noShow, setNoShow] = useState(keyOf(FEE, policy.no_show_fee_percent));

  const save = (body: Record<string, unknown>) =>
    patch.mutate(body, {
      onSuccess: () => toast.success("Changes saved. They apply to new bookings."),
      onError: (e: Error) => toast.error(e.message),
    });

  const saveRules = () => {
    const r: Record<string, unknown> = {};
    if (notice) r.min_notice_minutes = rawOf(NOTICE, notice);
    if (ahead) r.book_ahead_days = rawOf(AHEAD, ahead);
    if (autoConfirm) r.auto_confirm = rawOf(YESNO, autoConfirm);
    if (pick) r.customers_pick_member = rawOf(YESNO, pick);
    if (walkIns) r.walk_ins_welcome = rawOf(YESNO, walkIns);
    save({ booking_rules: r });
  };
  const savePolicy = () => {
    const c: Record<string, unknown> = {};
    if (free) c.free_until_hours = rawOf(FREE, free);
    if (late) c.late_fee_percent = rawOf(FEE, late);
    if (noShow) c.no_show_fee_percent = rawOf(FEE, noShow);
    save({ cancellation_policy: c });
  };

  const paused = pauseActive(biz?.pause);

  return (
    <div className="flex flex-col gap-4">
      <Card title="Pause bookings" sub="Your page stays visible. Existing bookings aren’t changed.">
        <div className="flex flex-wrap items-center gap-3">
          <span className="flex-1 text-sm font-semibold text-wha-navy">
            {paused && biz?.pause ? `Paused ${pauseText(biz.pause)}` : "Taking bookings"}
          </span>
          {paused ? (
            <Btn
              disabled={pause.isPending}
              onClick={() => pause.mutate(null, { onSuccess: () => toast.success("Taking bookings again"), onError: (e: Error) => toast.error(e.message) })}>
              Resume bookings
            </Btn>
          ) : (
            <span className="text-sm text-wha-muted">Use the “Taking bookings” button in the top bar to pause.</span>
          )}
        </div>
      </Card>

      <Card title="Booking rules" sub="How far ahead and how late clients can book online.">
        <ChipChoice label="Minimum notice" options={NOTICE} value={notice} onChange={setNotice} />
        <ChipChoice label="Clients can book up to" options={AHEAD} value={ahead} onChange={setAhead} />
        <ChipChoice label="Confirm bookings automatically" options={YESNO} value={autoConfirm} onChange={setAutoConfirm} />
        <ChipChoice label="Clients choose who they see" options={YESNO} value={pick} onChange={setPick} />
        <ChipChoice label="Walk-ins welcome" options={YESNO} value={walkIns} onChange={setWalkIns} />
        <p className="m-0 text-xs text-wha-muted">With automatic confirmation off, online bookings arrive as requests you accept or decline.</p>
        <div className="flex justify-end">
          <Btn variant="primary" disabled={patch.isPending} onClick={saveRules}>
            Save booking rules
          </Btn>
        </div>
      </Card>

      <Card title="Cancellation policy" sub="What clients who paid in the app get back when they cancel or don’t turn up.">
        <ChipChoice label="Free cancellation up to" options={FREE} value={free} onChange={setFree} />
        <ChipChoice label="Late cancellation fee" options={FEE} value={late} onChange={setLate} />
        <ChipChoice label="No-show fee" options={FEE} value={noShow} onChange={setNoShow} />
        <div className="flex justify-end">
          <Btn variant="primary" disabled={patch.isPending} onClick={savePolicy}>
            Save cancellation policy
          </Btn>
        </div>
      </Card>

      <Card title="Payouts & bank" sub="Where WHA sends money paid in the app.">
        <Link href="/dashboard/payouts" className="text-sm font-semibold text-wha-blue-dark hover:underline">
          Open Payouts
        </Link>
      </Card>

      <PhoneAlerts />
    </div>
  );
}
