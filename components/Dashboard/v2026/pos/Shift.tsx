"use client";
// The cash drawer: start a shift with a float, note cash put in or taken out,
// then count the drawer and close at the end of the day.
import { useCallback, useState } from "react";
import { v4 as uuid } from "uuid";
import { parseMoney } from "@/lib/pos/totals";
import type { Tone } from "../format";
import { dayLabel } from "../format";
import { Btn, ChipChoice, Drawer, Notice, Pill, Section, StatGrid, StatTile, SubHeading, TableCard, TextArea, td, th, theadRow, tr } from "../ui";
import { type PosShiftView, useCloseShift, useMoveCash, useOpenShift, usePosShifts } from "./api";
import { cash, Field, MoneyField, parseCount, Row } from "./parts";

/** An amount of cash: whole 5 cent steps, as there are no smaller coins. */
const parseCash = (text: string) => {
  const c = parseMoney(text);
  return c != null && c % 5 === 0 && c <= 10_000_000 ? c : null;
};
const CASH_ERROR = "Enter an amount in steps of 5 cents, like 200 or 12.50";

const result = (diff: number): [string, Tone] => (diff === 0 ? ["Matches", "green"] : diff < 0 ? [`${cash(-diff)} short`, "red"] : [`${cash(diff)} over`, "amber"]);
const at = (w: { date: string; time_text: string }) => `${dayLabel(w.date)}, ${w.time_text}`;
const by = (name: string | null) => (name ? ` by ${name}` : "");

export function Shift({ canManage }: { canManage: boolean }) {
  const { data, isLoading, error, refetch } = usePosShifts();
  const [dialog, setDialog] = useState<"cash" | "close" | null>(null);
  const [shown, setShown] = useState<PosShiftView | null>(null);
  const close = useCallback(() => setDialog(null), []);
  const closeShown = useCallback(() => setShown(null), []);
  const s = data?.current;

  if (isLoading) return <span role="status" aria-label="Loading the shift" className="block h-64 animate-pulse rounded-2xl bg-[#E2E9F5]" />;
  if (!data) return <Notice tone="red">We couldn’t load the shift. {error?.message}</Notice>;
  return (
    <div className="flex flex-col gap-5">
      {s ? (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex min-w-[240px] flex-1 flex-col gap-0.5">
              <h2 className="m-0 font-display text-lg font-bold text-wha-navy">Shift open</h2>
              <span className="text-sm text-wha-muted">
                Started {at(s.opened)}
                {by(s.opened.by_name)}
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              <Btn onClick={() => setDialog("cash")}>Cash in or out</Btn>
              <Btn
                variant="primary"
                onClick={() => {
                  // Sales from another screen may have come in since the last look.
                  refetch();
                  setDialog("close");
                }}>
                Count and close
              </Btn>
            </div>
          </div>
          <StatGrid>
            <StatTile k="Should be in the drawer" v={cash(s.expected_cents)} sub={`Including the ${cash(s.float_cents)} float`} />
            <StatTile k="Cash sales" v={cash(s.cash_sales_cents)} sub={s.cash_refunds_cents ? `${cash(s.cash_refunds_cents)} refunded in cash` : "No cash refunds"} />
            <StatTile k="Cash in and out" v={cash(s.cash_in_cents - s.cash_out_cents)} sub={`${cash(s.cash_in_cents)} in, ${cash(s.cash_out_cents)} out`} />
            <StatTile k="Card" v={cash(s.card_cents)} sub={`${s.sales} ${s.sales === 1 ? "sale" : "sales"} this shift`} />
          </StatGrid>
          {s.movements.length ? (
            <Section title="Cash in and out">
              <Movements shift={s} />
            </Section>
          ) : null}
        </>
      ) : (
        <StartShift />
      )}

      {canManage ? (
        <TableCard label="Past shifts" empty={data.past.length ? undefined : "Closed shifts will show here."}>
          <thead>
            <tr className={theadRow}>
              <th className={th}>Past shifts</th>
              <th className={th}>Closed by</th>
              <th className={`${th} text-right`}>Expected</th>
              <th className={`${th} text-right`}>Counted</th>
              <th className={th}>Result</th>
              <th className={th}>
                <span className="sr-only">Open</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {data.past.map((p) => (
              <tr key={p.id} className={tr}>
                <td className={`${td} font-semibold text-wha-navy`}>{at(p.opened)}</td>
                <td className={td}>{p.closed?.by_name ?? "—"}</td>
                <td className={`${td} text-right tabular-nums`}>{cash(p.expected_cents)}</td>
                <td className={`${td} text-right tabular-nums`}>{cash(p.counted_cents ?? 0)}</td>
                <td className={td}>
                  <Pill tone={result(p.difference_cents ?? 0)[1]}>{result(p.difference_cents ?? 0)[0]}</Pill>
                </td>
                <td className={`${td} text-right`}>
                  <Btn size="sm" onClick={() => setShown(p)} aria-label={`Open the shift from ${at(p.opened)}`}>
                    View
                  </Btn>
                </td>
              </tr>
            ))}
          </tbody>
        </TableCard>
      ) : null}

      {dialog === "cash" && s ? <CashDrawer shift={s} onClose={close} /> : null}
      {dialog === "close" && s ? (
        <CloseDrawer
          shift={s}
          onClose={close}
          onClosed={(done) => {
            setDialog(null);
            setShown(done);
          }}
        />
      ) : null}
      {shown ? <ShiftDrawer shift={shown} onClose={closeShown} /> : null}
    </div>
  );
}

function StartShift() {
  const open = useOpenShift();
  const [float, setFloat] = useState("");
  const cents = parseCash(float);
  return (
    <Section title="Start a shift">
      <form
        className="flex max-w-md flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (cents != null && !open.isPending) open.mutate({ float_cents: cents });
        }}>
        <p className="m-0 text-sm text-wha-muted">Count the cash in the drawer before you start. At the end of the day, you count it again and we’ll tell you if it matches your sales.</p>
        {open.isError ? <Notice tone="red">{open.error.message}</Notice> : null}
        <MoneyField label="Cash in the drawer now (A$)" value={float} onChange={(e) => setFloat(e.target.value)} error={float.trim() && cents == null ? CASH_ERROR : null} hint="Enter 0 if it’s empty." />
        <Btn variant="primary" type="submit" className="self-start" disabled={cents == null || open.isPending}>
          {open.isPending ? "Starting…" : "Start shift"}
        </Btn>
      </form>
    </Section>
  );
}

function CashDrawer({ shift, onClose }: { shift: PosShiftView; onClose: () => void }) {
  const move = useMoveCash(shift.id);
  const [key] = useState(() => uuid());
  const [type, setType] = useState<"in" | "out">("out");
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const cents = parseCash(amount);
  const ok = !!cents && !!reason.trim();
  return (
    <Drawer
      open
      onClose={onClose}
      title="Cash in or out"
      footer={
        <Btn variant="primary" type="submit" form="pos-cash" disabled={!ok || move.isPending}>
          {move.isPending ? "Saving…" : `Record cash ${type}`}
        </Btn>
      }>
      {move.isError ? <Notice tone="red">{move.error.message}</Notice> : null}
      <form
        id="pos-cash"
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (ok && !move.isPending) move.mutate({ key, type, amount_cents: cents, reason: reason.trim() }, { onSuccess: onClose });
        }}>
        <ChipChoice
          label="What happened?"
          value={type}
          onChange={setType}
          options={[
            { value: "out", label: "Cash taken out" },
            { value: "in", label: "Cash put in" },
          ]}
        />
        <MoneyField label="Amount (A$)" value={amount} onChange={(e) => setAmount(e.target.value)} error={amount.trim() && !cents ? CASH_ERROR : null} />
        <Field label="What for?" maxLength={120} placeholder={type === "out" ? "Milk, or a trip to the bank" : "More change"} value={reason} onChange={(e) => setReason(e.target.value)} />
      </form>
    </Drawer>
  );
}

const MONEY = [10000, 5000, 2000, 1000, 500, 200, 100, 50, 20, 10, 5];
const coin = (c: number) => (c >= 100 ? `$${c / 100}` : `${c}c`);

function CloseDrawer({ shift, onClose, onClosed }: { shift: PosShiftView; onClose: () => void; onClosed: (s: PosShiftView) => void }) {
  const finish = useCloseShift(shift.id);
  const [how, setHow] = useState<"count" | "total">("count");
  const [counts, setCounts] = useState<Record<number, string>>({});
  const [total, setTotal] = useState("");
  const [note, setNote] = useState("");
  const filled = MONEY.filter((c) => counts[c]?.trim());
  const wrong = filled.some((c) => parseCount(counts[c]) == null);
  const counted = how === "total" ? parseCash(total) : !filled.length || wrong ? null : filled.reduce((n, c) => n + c * parseCount(counts[c])!, 0);
  const diff = counted == null ? null : counted - shift.expected_cents;
  return (
    <Drawer
      open
      onClose={onClose}
      title="Count and close"
      subs={["Count all the cash in the drawer, including the float."]}
      footer={
        <Btn
          variant="primary"
          disabled={counted == null || finish.isPending}
          onClick={() => finish.mutate({ counted_cents: counted!, note: note.trim() || undefined }, { onSuccess: onClosed })}>
          {finish.isPending ? "Closing…" : "Close shift"}
        </Btn>
      }>
      {finish.isError ? <Notice tone="red">{finish.error.message}</Notice> : null}
      <ChipChoice
        label="How do you want to count?"
        value={how}
        onChange={setHow}
        options={[
          { value: "count", label: "Notes and coins" },
          { value: "total", label: "Enter the total" },
        ]}
      />
      {how === "count" ? (
        <div role="group" aria-label="How many of each" className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">
          {MONEY.map((c) => (
            <Field
              key={c}
              label={coin(c)}
              inputMode="numeric"
              autoComplete="off"
              placeholder="0"
              value={counts[c] ?? ""}
              onChange={(e) => setCounts({ ...counts, [c]: e.target.value })}
              error={counts[c]?.trim() && parseCount(counts[c]) == null ? "Whole number" : null}
            />
          ))}
        </div>
      ) : (
        <MoneyField label="Cash in the drawer (A$)" value={total} onChange={(e) => setTotal(e.target.value)} error={total.trim() && parseCash(total) == null ? CASH_ERROR : null} />
      )}
      {counted != null && diff != null ? (
        <div role="status" className="flex flex-col gap-1.5 rounded-[14px] bg-[#F7F9FE] p-4">
          <Row strong k="Counted" v={cash(counted)} />
          <Row k="Should be in the drawer" v={cash(shift.expected_cents)} />
          <Row k="Result" v={<Pill tone={result(diff)[1]}>{result(diff)[0]}</Pill>} />
        </div>
      ) : null}
      <TextArea label="Note (optional)" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
    </Drawer>
  );
}

function Movements({ shift: s }: { shift: PosShiftView }) {
  return (
    <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
      {s.movements.map((m, i) => (
        <li key={i} className="flex flex-col gap-0.5">
          <Row k={m.reason} v={cash(m.type === "in" ? m.amount_cents : -m.amount_cents)} />
          <span className="text-xs text-wha-muted">
            {at(m)}
            {by(m.by_name)}
          </span>
        </li>
      ))}
    </ul>
  );
}

function ShiftDrawer({ shift: s, onClose }: { shift: PosShiftView; onClose: () => void }) {
  const [label, tone] = result(s.difference_cents ?? 0);
  return (
    <Drawer
      open
      onClose={onClose}
      title="Shift closed"
      pill={<Pill tone={tone}>{label}</Pill>}
      subs={[`Started ${at(s.opened)}${by(s.opened.by_name)}`, s.closed ? `Closed ${at(s.closed)}${by(s.closed.by_name)}` : null]}
      footer={
        <Btn variant="primary" onClick={onClose}>
          Done
        </Btn>
      }>
      <div className="flex flex-col gap-1.5">
        <Row k="Float at the start" v={cash(s.float_cents)} />
        <Row k="Cash sales" v={cash(s.cash_sales_cents)} />
        {s.cash_refunds_cents ? <Row k="Cash refunds" v={cash(-s.cash_refunds_cents)} /> : null}
        {s.cash_in_cents ? <Row k="Cash put in" v={cash(s.cash_in_cents)} /> : null}
        {s.cash_out_cents ? <Row k="Cash taken out" v={cash(-s.cash_out_cents)} /> : null}
        <Row strong k="Should be in the drawer" v={cash(s.expected_cents)} />
        <Row strong k="Counted" v={cash(s.counted_cents ?? 0)} />
      </div>
      <div className="flex flex-col gap-1.5 border-t border-[#EDF0F6] pt-3">
        <Row k="Sales" v={s.sales} />
        <Row k="Card, after refunds" v={cash(s.card_cents)} />
      </div>
      {s.note ? <Notice>{s.note}</Notice> : null}
      {s.movements.length ? (
        <>
          <SubHeading>Cash in and out</SubHeading>
          <Movements shift={s} />
        </>
      ) : null}
    </Drawer>
  );
}
