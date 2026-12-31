"use client";
// A sale's receipt: on screen, printed (sized for receipt printers and plain
// paper alike) and emailed.
import { useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { Printer } from "lucide-react";
import { formatAbn } from "@/lib/platform-settings";
import { receiptTitle } from "@/lib/pos/receipt";
import { dayLabel } from "../format";
import { Btn, Notice } from "../ui";
import { type PosOrderView, useEmailReceipt } from "./api";
import { cash, Field, METHOD_LABEL, Row, cardName } from "./parts";

function ReceiptBody({ order: o }: { order: PosOrderView }) {
  const s = o.seller;
  const gst = o.gst_cents - o.refunds.reduce((n, r) => n + r.gst_cents, 0);
  return (
    <div className="flex flex-col gap-3 text-wha-navy">
      <div className="flex flex-col items-center gap-0.5 text-center text-[13px] text-wha-ink-2">
        <span className="font-display text-lg font-bold text-wha-navy">{s.name}</span>
        {s.abn ? <span>ABN {formatAbn(s.abn)}</span> : null}
        {s.address ? <span>{s.address}</span> : null}
        {s.phone ? <span>{s.phone}</span> : null}
      </div>
      <div className="flex flex-col items-center text-center text-[13px]">
        <span className="font-semibold">
          {receiptTitle(o)} #{o.number}
        </span>
        <span className="text-wha-ink-2">
          {dayLabel(o.date, { day: "numeric", month: "short", year: "numeric" })} · {o.time_text}
        </span>
        {o.customer_name ? <span className="text-wha-ink-2">{o.customer_name}</span> : null}
      </div>
      <div className="flex flex-col gap-1.5 border-t border-dashed border-wha-line-2 pt-3">
        {o.lines.map((l, i) => (
          <Row
            key={i}
            k={`${l.quantity > 1 ? `${l.quantity} × ` : ""}${l.name}${s.gst_registered && l.gst_free ? " (no GST)" : ""}`}
            v={cash(l.unit_cents * l.quantity)}
          />
        ))}
        {o.discount_cents ? <Row k="Discount" v={cash(-o.discount_cents)} /> : null}
      </div>
      <div className="flex flex-col gap-1.5 border-t border-dashed border-wha-line-2 pt-3">
        <Row strong k="Total" v={cash(o.total_cents)} />
        {s.gst_registered ? <Row k="GST included" v={cash(gst)} /> : null}
        {o.rounding_cents ? <Row k="Cash rounding" v={cash(o.rounding_cents)} /> : null}
        {o.payments.map((p, i) => (
          <Row
            key={i}
            k={p.method === "cash" && p.change_cents ? `Cash (${cash(p.tendered_cents ?? 0)} received, ${cash(p.change_cents)} change)` : p.card ? cardName(p.card) : `${METHOD_LABEL[p.method]}${p.reference ? ` · ${p.reference}` : ""}`}
            v={cash(p.amount_cents)}
          />
        ))}
        {o.payments.map((p, i) => {
          const bits = p.card ? [p.card.app_name, p.card.aid ? `AID ${p.card.aid}` : null, p.card.auth_code ? `Auth ${p.card.auth_code}` : null].filter(Boolean) : [];
          return bits.length ? (
            <span key={i} className="text-xs text-wha-muted">
              {bits.join(" · ")}
            </span>
          ) : null;
        })}
        {o.refunds.map((r, i) => (
          <Row key={i} k={`Refund, ${METHOD_LABEL[r.method].toLowerCase()} · ${dayLabel(r.date, { day: "numeric", month: "short" })}${r.pending ? " (waiting for Stripe)" : ""}`} v={cash(-r.paid_out_cents)} />
        ))}
      </div>
    </div>
  );
}

// Printing hides the whole app and shows only the copy placed next to it.
const PRINT_CSS = `
#wha-pos-receipt { display: none; }
@media print {
  @page { margin: 6mm; }
  html, body { background: #fff !important; }
  body > *:not(#wha-pos-receipt) { display: none !important; }
  #wha-pos-receipt { display: block; max-width: 80mm; margin: 0 auto; }
}`;

const never = () => () => {};

export function Receipt({ order }: { order: PosOrderView }) {
  const inBrowser = useSyncExternalStore(never, () => true, () => false);
  const mail = useEmailReceipt(order.id);
  const [email, setEmail] = useState("");
  return (
    <div className="flex flex-col gap-4">
      <div className="rounded-2xl border border-[#E8EDF5] p-5">
        <ReceiptBody order={order} />
      </div>
      <form
        className="flex items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          mail.mutate(email.trim());
        }}>
        <Field className="flex-1" label="Email the receipt" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="customer@example.com" autoComplete="off" />
        <Btn type="submit" className="h-11" disabled={!email.trim() || mail.isPending}>
          {mail.isPending ? "Sending…" : "Send"}
        </Btn>
        <Btn className="h-11" onClick={() => window.print()}>
          <Printer size={16} aria-hidden="true" />
          Print
        </Btn>
      </form>
      {mail.isSuccess ? <Notice tone="green">Receipt sent to {mail.variables}.</Notice> : null}
      {mail.isError ? <Notice tone="red">{mail.error.message}</Notice> : null}
      {inBrowser
        ? createPortal(
            <div id="wha-pos-receipt" aria-hidden="true">
              <style>{PRINT_CSS}</style>
              <ReceiptBody order={order} />
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
