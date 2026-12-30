"use client";

// "Adjust points": find one customer by email, see their balance, then add or
// remove points with a reason. Nothing is written until the admin confirms
// the summary.

import { useState } from "react";
import { num } from "../console/format";
import { Drawer } from "../console/Drawer";
import { Avatar, Btn, ChoiceChips, Field, Notice, StatBox, inputCls } from "../console/ui";
import { aud, findPointsCustomer, useAdjustPoints, type PointsCustomer } from "./api";

// Same limits as the route (server/lib/points.ts, POST /api/super-admin/rewards/adjust).
const MAX_POINTS = 100_000;
const REASON_MIN = 3;
const REASON_MAX = 200;

type Direction = "add" | "remove";

export default function AdjustPointsDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [email, setEmail] = useState("");
  const [finding, setFinding] = useState(false);
  const [findError, setFindError] = useState<string | null>(null);
  const [customer, setCustomer] = useState<PointsCustomer | null>(null);
  const [direction, setDirection] = useState<Direction | null>(null);
  const [pointsText, setPointsText] = useState("");
  const [reason, setReason] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [done, setDone] = useState<{ points: number; balance: number } | null>(null);
  const adjust = useAdjustPoints();

  const points = /^\d+$/.test(pointsText.trim()) ? Number(pointsText.trim()) : NaN;
  const why = reason.trim();
  const problem = !customer
    ? null
    : !direction
      ? "Choose whether to add or remove points."
      : !(points >= 1)
        ? "Enter a whole number of points."
        : points > MAX_POINTS
          ? `One adjustment can move at most ${num(MAX_POINTS)} points.`
          : direction === "remove" && points > customer.balance
            ? `This customer only has ${num(customer.balance)} points to use.`
            : why.length < REASON_MIN
              ? "Give a reason."
              : null;
  const ready = !!customer && !problem;
  const after = customer && ready ? customer.balance + (direction === "add" ? points : -points) : null;

  async function find(e: React.FormEvent) {
    e.preventDefault();
    const value = email.trim();
    if (!value || finding) return;
    setFinding(true);
    setFindError(null);
    setCustomer(null);
    setConfirming(false);
    setDone(null);
    adjust.reset();
    try {
      setCustomer(await findPointsCustomer(value));
    } catch (err) {
      setFindError(err instanceof Error ? err.message : "We couldn’t look that up.");
    } finally {
      setFinding(false);
    }
  }

  function submit() {
    if (!customer || !ready || !direction) return;
    const signed = direction === "add" ? points : -points;
    adjust.mutate(
      { user_id: customer.id, points: signed, reason: why },
      {
        onSuccess: (res) => {
          setDone({ points: signed, balance: res.data.balance });
          setCustomer({ ...customer, balance: res.data.balance, pending: res.data.pending, balance_value: res.data.balance_value });
          setConfirming(false);
          setPointsText("");
          setReason("");
          setDirection(null);
        },
        // Back to the form, where the route's message is shown.
        onError: () => setConfirming(false),
      },
    );
  }

  const footer = !customer ? null : confirming ? (
    <>
      <Btn onClick={() => setConfirming(false)} disabled={adjust.isPending}>
        Back
      </Btn>
      <Btn variant={direction === "remove" ? "danger" : "primary"} loading={adjust.isPending} onClick={submit}>
        {direction === "remove" ? `Remove ${num(points)} points` : `Add ${num(points)} points`}
      </Btn>
    </>
  ) : (
    <>
      <Btn onClick={onClose}>{done ? "Done" : "Cancel"}</Btn>
      <Btn variant="primary" disabled={!ready} onClick={() => setConfirming(true)}>
        Review
      </Btn>
    </>
  );

  return (
    <Drawer open={open} onClose={onClose} title="Adjust points" subtitle="Add or remove reward points for one customer" footer={footer}>
      <form onSubmit={find} className="flex flex-col gap-2">
        <div className="flex items-end gap-2">
          <div className="flex-1">
            <Field label="Customer email">
              <input
                type="email"
                autoComplete="off"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={confirming}
                className={inputCls}
              />
            </Field>
          </div>
          <Btn type="submit" loading={finding} disabled={!email.trim() || confirming} className="mb-0.5">
            Find
          </Btn>
        </div>
        <span className="text-xs text-wha-muted">The full email address on their WHA account.</span>
        {findError ? (
          <p role="alert" className="m-0 text-[13px] font-semibold text-[#B42318]">
            {findError}
          </p>
        ) : null}
      </form>

      {done ? (
        <Notice tone="green">
          {done.points > 0 ? `${num(done.points)} points added.` : `${num(-done.points)} points removed.`} The balance is now{" "}
          {num(done.balance)} points.
        </Notice>
      ) : null}

      {customer ? (
        <>
          <div className="flex items-center gap-3 rounded-xl border border-[#E8EDF5] p-3">
            <Avatar name={customer.name || customer.email} src={customer.image} size={40} />
            <span className="flex min-w-0 flex-col">
              <span className="truncate text-sm font-semibold">{customer.name || customer.email}</span>
              <span className="truncate text-xs text-wha-muted">{customer.email}</span>
            </span>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <StatBox k="Points to use now" v={`${num(customer.balance)} (${aud(customer.balance_value)})`} />
            <StatBox k="Pending" v={num(customer.pending)} />
          </div>

          {confirming && direction ? (
            <Notice tone={direction === "remove" ? "amber" : "blue"}>
              {direction === "add" ? "Add" : "Remove"} {num(points)} points ({aud(points / 100)}){" "}
              {direction === "add" ? "to" : "from"} {customer.name || customer.email}? Their balance goes from{" "}
              {num(customer.balance)} to {num(after ?? customer.balance)} points. Reason: “{why}”. This is recorded under your name
              and can’t be undone, only corrected with another adjustment.
            </Notice>
          ) : (
            <>
              <ChoiceChips<Direction>
                label="What to do"
                options={[
                  { value: "add", label: "Add points" },
                  { value: "remove", label: "Remove points" },
                ]}
                value={direction}
                onChange={setDirection}
              />
              <Field label="Points" hint={points >= 1 ? `Worth ${aud(points / 100)} (100 points = A$1)` : "100 points = A$1"}>
                <input
                  inputMode="numeric"
                  value={pointsText}
                  onChange={(e) => setPointsText(e.target.value.replace(/[^\d]/g, ""))}
                  className={inputCls}
                />
              </Field>
              <Field label="Reason" hint={`Kept on the ledger for admins. The customer sees “Points ${direction === "remove" ? "removed" : "added"} by WHA”, not this.`}>
                <textarea
                  rows={3}
                  maxLength={REASON_MAX}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  className={inputCls}
                />
              </Field>
              {problem && (pointsText || why) ? <p className="m-0 text-[13px] text-wha-ink-2">{problem}</p> : null}
              {adjust.isError ? (
                <p role="alert" className="m-0 text-[13px] font-semibold text-[#B42318]">
                  {adjust.error instanceof Error ? adjust.error.message : "The adjustment didn’t go through."}
                </p>
              ) : null}
            </>
          )}
        </>
      ) : null}
    </Drawer>
  );
}
