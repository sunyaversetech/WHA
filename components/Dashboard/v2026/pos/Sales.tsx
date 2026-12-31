"use client";
// A day's register sales, with receipts and refunds.
import { useCallback, useState } from "react";
import { v4 as uuid } from "uuid";
import { parseMoney } from "@/lib/pos/totals";
import type { Tone } from "../format";
import { dayLabel } from "../format";
import { Btn, ChipChoice, Drawer, ModeBox, Notice, Pill, RowSkeleton, StatGrid, StatTile, TableCard, td, th, theadRow, tr } from "../ui";
import { type PosMethod, type PosOrderView, usePosCatalog, usePosDay, useRefund } from "./api";
import { cash, Check, Field, METHOD_LABEL, MoneyField } from "./parts";
import { Receipt } from "./Receipt";

const STATUS: Record<PosOrderView["status"], [string, Tone]> = {
  paid: ["Paid", "green"],
  partially_refunded: ["Part refunded", "amber"],
  refunded: ["Refunded", "grey"],
};

export function Sales({ canManage, active }: { canManage: boolean; active: boolean }) {
  const [date, setDate] = useState<string | null>(null);
  const [open, setOpen] = useState<PosOrderView | null>(null);
  const { data, isLoading, error } = usePosDay(date, active);
  const close = useCallback(() => setOpen(null), []);
  const s = data?.summary;
  return (
    <div className="flex flex-col gap-5">
      <Field
        className="w-full sm:w-[220px]"
        label="Day"
        type="date"
        value={date ?? data?.date ?? ""}
        max={data?.today}
        onChange={(e) => setDate(e.target.value || null)}
      />
      <StatGrid>
        <StatTile k="Taken" loading={isLoading} v={cash(s?.taken_cents ?? 0)} sub={`${s?.sales ?? 0} ${s?.sales === 1 ? "sale" : "sales"}`} />
        <StatTile k="Refunded" loading={isLoading} v={cash(s?.refunded_cents ?? 0)} sub="Given back this day" />
        <StatTile k="Cash" loading={isLoading} v={cash(s?.cash_cents ?? 0)} sub="After refunds" />
        <StatTile k="Card" loading={isLoading} v={cash(s?.card_cents ?? 0)} sub={s?.reader_fee_cents ? `After refunds. WHA reader fees: ${cash(s.reader_fee_cents)}` : "After refunds"} />
      </StatGrid>
      <TableCard
        label="Sales"
        empty={error ? `We couldn’t load sales. ${error.message}` : !isLoading && !data?.items.length ? `No sales on ${data ? dayLabel(data.date) : "this day"}.` : undefined}>
        <thead>
          <tr className={theadRow}>
            <th className={th}>Sale</th>
            <th className={th}>Time</th>
            <th className={th}>Items</th>
            <th className={th}>Paid by</th>
            <th className={th}>Sold by</th>
            <th className={`${th} text-right`}>Total</th>
            <th className={th}>Status</th>
            <th className={th}>
              <span className="sr-only">Open</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {isLoading ? (
            <RowSkeleton cols={8} />
          ) : (
            data?.items.map((o) => (
              <tr key={o.id} className={tr}>
                <td className={`${td} font-semibold text-wha-navy`}>#{o.number}</td>
                <td className={td}>{o.time_text}</td>
                <td className={`${td} max-w-[260px] truncate`}>{o.lines.map((l) => (l.quantity > 1 ? `${l.quantity} × ${l.name}` : l.name)).join(", ")}</td>
                <td className={td}>{[...new Set(o.payments.map((p) => METHOD_LABEL[p.method]))].join(" + ") || "—"}</td>
                <td className={td}>{o.sold_by_name ?? "—"}</td>
                <td className={`${td} text-right tabular-nums`}>{cash(o.paid_cents)}</td>
                <td className={td}>
                  <Pill tone={STATUS[o.status][1]}>{STATUS[o.status][0]}</Pill>
                </td>
                <td className={`${td} text-right`}>
                  <Btn size="sm" onClick={() => setOpen(o)} aria-label={`Open sale ${o.number}`}>
                    View
                  </Btn>
                </td>
              </tr>
            ))
          )}
        </tbody>
      </TableCard>
      {open ? <SaleDrawer key={open.id} sale={open} canManage={canManage} onChange={setOpen} onClose={close} /> : null}
    </div>
  );
}

function SaleDrawer({ sale: o, canManage, onChange, onClose }: { sale: PosOrderView; canManage: boolean; onChange: (o: PosOrderView) => void; onClose: () => void }) {
  const refund = useRefund(o.id);
  const [refunding, setRefunding] = useState(false);
  const [refundKey, setRefundKey] = useState(() => uuid());
  const [method, setMethod] = useState<PosMethod>(() => (o.reader_refundable_cents > 0 ? "reader_card" : (o.payments.find((p) => p.method !== "reader_card")?.method ?? "cash")));
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [returned, setReturned] = useState<Record<string, number>>({});
  const catalog = usePosCatalog().data;
  // Only products whose stock is tracked, and that haven't all come back.
  const returnable = o.products.filter((p) => p.quantity > p.restocked && catalog?.products.some((c) => c.id === p.product_id && c.stock != null));
  const restock = returnable.filter((p) => returned[p.product_id]).map((p) => ({ product_id: p.product_id, quantity: returned[p.product_id] }));
  const onReader = method === "reader_card";
  const left = onReader ? o.reader_refundable_cents : o.paid_cents - o.refunded_cents;
  const cents = amount.trim() ? parseMoney(amount) : left;
  const problem = cents == null || cents === 0 ? "Enter an amount, like 12.50" : cents > left ? `Up to ${cash(left)} can be refunded` : null;

  return (
    <Drawer
      open
      onClose={onClose}
      title={`Sale #${o.number}`}
      pill={<Pill tone={STATUS[o.status][1]}>{STATUS[o.status][0]}</Pill>}
      subs={[`${dayLabel(o.date)} · ${o.time_text}${o.sold_by_name ? ` · sold by ${o.sold_by_name}` : ""}`]}
      footer={
        refunding ? (
          <>
            <Btn onClick={() => setRefunding(false)}>Back</Btn>
            <Btn
              variant="danger"
              disabled={!!problem || refund.isPending}
              onClick={() =>
                refund.mutate(
                  { key: refundKey, amount_cents: cents!, method, reason: reason.trim() || undefined, restock: restock.length ? restock : undefined },
                  {
                    onSuccess: (next) => {
                      onChange(next);
                      if (!next.reader_refundable_cents) setMethod("cash");
                      setRefunding(false);
                      setRefundKey(uuid());
                      setAmount("");
                      setReason("");
                      setReturned({});
                    },
                  },
                )
              }>
              {refund.isPending ? "Saving…" : `${onReader ? "Send" : "Record"} ${problem ? "" : `${cash(cents!)} `}refund`}
            </Btn>
          </>
        ) : (
          <>
            {canManage && o.paid_cents > o.refunded_cents ? <Btn onClick={() => setRefunding(true)}>Refund</Btn> : null}
            <Btn variant="primary" onClick={onClose}>
              Done
            </Btn>
          </>
        )
      }>
      {refund.isError ? <Notice tone="red">{refund.error.message}</Notice> : null}
      {refunding ? (
        <ModeBox title="Refund this sale" hint={onReader ? "Stripe sends this back to the card they paid with. It can take a few days to show. WHA’s fee isn’t returned." : "This records the refund. Hand back the cash, or refund the card on your own terminal, yourself."}>
          <ChipChoice
            label="Refund by"
            value={method}
            onChange={setMethod}
            options={[
              ...(o.reader_refundable_cents > 0 ? [{ value: "reader_card" as const, label: "Back to their card" }] : []),
              { value: "cash", label: "Cash" },
              { value: "external_card", label: "Card on your terminal" },
            ]}
          />
          <MoneyField label="Amount" value={amount} placeholder={(left / 100).toFixed(2)} onChange={(e) => setAmount(e.target.value)} error={problem} hint={`Leave empty to refund everything left: ${cash(left)}.`} />
          <Field label="Reason (optional)" maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} />
          {returnable.map((p) => {
            const max = p.quantity - p.restocked;
            const n = returned[p.product_id] ?? 0;
            const set = (v: number) => setReturned({ ...returned, [p.product_id]: v });
            return (
              <div key={p.product_id} className="flex flex-wrap items-center gap-3">
                <Check label={`Put ${p.name} back in stock`} checked={n > 0} onChange={(on) => set(on ? max : 0)} />
                {n > 0 && max > 1 ? (
                  <select
                    aria-label={`How many ${p.name} came back`}
                    value={n}
                    onChange={(e) => set(Number(e.target.value))}
                    className="h-9 rounded-xl border-[1.5px] border-wha-line bg-white px-2 text-sm text-wha-navy">
                    {Array.from({ length: max }, (_, i) => (
                      <option key={i} value={i + 1}>
                        {i + 1} of {max}
                      </option>
                    ))}
                  </select>
                ) : null}
              </div>
            );
          })}
        </ModeBox>
      ) : null}
      <Receipt order={o} />
    </Drawer>
  );
}
