"use client";
// One product's stock: receive it, take some out, recount it, and see why it changed.
import { useState } from "react";
import { v4 as uuid } from "uuid";
import { dayLabel } from "../format";
import { Btn, ChipChoice, Drawer, Notice, Pill, SubHeading } from "../ui";
import { type PosProductItem, type StockMove, useAdjustStock, useProductMutations, useStockHistory } from "./api";
import { Field, parseCount, stockNote } from "./parts";

type Kind = "received" | "removed" | "count";

const WHY: Record<StockMove["kind"], string> = { sale: "Sold", refund: "Returned", received: "Received", removed: "Taken out", count: "Counted" };

export function StockDrawer({ product: p, onClose }: { product: PosProductItem; onClose: () => void }) {
  const tracked = p.stock != null;
  const adjust = useAdjustStock(p.id);
  const { save } = useProductMutations();
  const history = useStockHistory(p.id);
  const [picked, setKind] = useState<Kind>("received");
  const [quantity, setQuantity] = useState("");
  const [note, setNote] = useState("");
  const [low, setLow] = useState(p.low_stock_at == null ? "" : String(p.low_stock_at));
  // The same key until it's saved, so pressing again after a dropped connection changes stock once.
  const [key, setKey] = useState(() => uuid());
  const kind = tracked ? picked : "count";
  const n = parseCount(quantity);
  const ok = n != null && (kind === "count" || n > 0);
  const lowN = low.trim() ? parseCount(low) : null;
  const lowOk = !low.trim() || lowN != null;
  const after = !ok || !tracked ? null : kind === "count" ? n : p.stock! + (kind === "removed" ? -n : n);
  const state = stockNote(p);
  const error = adjust.error ?? save.error;
  const change = (set: () => void) => {
    set();
    setKey(uuid());
  };

  return (
    <Drawer
      open
      onClose={onClose}
      title={p.name}
      pill={state ? <Pill tone={state.tone}>{state.text}</Pill> : <Pill>Not tracked</Pill>}
      footer={
        <Btn variant="primary" type="submit" form="pos-stock" disabled={!ok || adjust.isPending}>
          {adjust.isPending ? "Saving…" : tracked ? "Update stock" : "Start tracking"}
        </Btn>
      }>
      {error ? <Notice tone="red">{error.message}</Notice> : null}
      <form
        id="pos-stock"
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!ok || adjust.isPending) return;
          adjust.mutate(
            { key, kind, quantity: n, note: note.trim() || undefined },
            {
              onSuccess: () => {
                setQuantity("");
                setNote("");
                setKey(uuid());
              },
            },
          );
        }}>
        {tracked ? (
          <ChipChoice
            label="What changed?"
            value={picked}
            onChange={(k) => change(() => setKind(k))}
            options={[
              { value: "received", label: "Stock received" },
              { value: "removed", label: "Damaged or used" },
              { value: "count", label: "Recount" },
            ]}
          />
        ) : null}
        <Field
          label={kind === "count" ? "How many do you have?" : "How many?"}
          inputMode="numeric"
          autoComplete="off"
          value={quantity}
          onChange={(e) => change(() => setQuantity(e.target.value))}
          error={quantity.trim() && !ok ? "Enter a whole number" : null}
          hint={after == null ? (tracked ? undefined : "Each sale takes it down from here.") : `Stock will be ${after}.`}
        />
        <Field label="Note (optional)" maxLength={120} value={note} onChange={(e) => change(() => setNote(e.target.value))} />
      </form>
      {tracked ? (
        <>
          <form
            className="flex items-end gap-2 border-t border-[#EDF0F6] pt-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (lowOk) save.mutate({ productId: p.id, input: { low_stock_at: lowN } });
            }}>
            <Field className="flex-1" label="Warn me when stock is down to" inputMode="numeric" autoComplete="off" placeholder="No warning" value={low} onChange={(e) => setLow(e.target.value)} />
            <Btn type="submit" className="h-11" disabled={!lowOk || save.isPending || lowN === p.low_stock_at}>
              Save warning
            </Btn>
          </form>
          <Btn variant="ghost" className="self-start" disabled={save.isPending} onClick={() => save.mutate({ productId: p.id, input: { track_stock: false } })}>
            Stop tracking stock
          </Btn>
        </>
      ) : null}
      {history.data?.length ? (
        <>
          <SubHeading>History</SubHeading>
          <ul className="m-0 flex list-none flex-col p-0">
            {history.data.map((m) => (
              <li key={m.id} className="flex items-baseline gap-3 border-b border-[#F0F3F8] py-2.5 text-sm text-wha-navy">
                <span className="w-12 shrink-0 text-right font-semibold tabular-nums">{m.change > 0 ? `+${m.change}` : m.change < 0 ? `−${-m.change}` : "0"}</span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="break-words">
                    {WHY[m.kind]}
                    {m.note ? `: ${m.note}` : ""}
                  </span>
                  <span className="text-xs text-wha-muted">
                    {dayLabel(m.date)} · {m.time_text}
                    {m.by_name ? ` · ${m.by_name}` : ""}
                  </span>
                </span>
                <span className="shrink-0 tabular-nums text-wha-ink-2">{m.after} left</span>
              </li>
            ))}
          </ul>
        </>
      ) : null}
      {history.isError ? <Notice tone="amber">We couldn’t load this product’s history. {history.error.message}</Notice> : null}
    </Drawer>
  );
}
