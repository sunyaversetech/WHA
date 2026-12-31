"use client";
// Taking payment: cash (with change), a WHA card reader, the business's own
// card terminal, or a mix. Payments on its own terminal are only recorded here.
import { useCallback, useState } from "react";
import { X } from "lucide-react";
import { cashDue, parseMoney, type PosDiscount } from "@/lib/pos/totals";
import { ApiError } from "../api";
import { Btn, ChipChoice, Drawer, Notice } from "../ui";
import { READER_MIN_CENTS } from "@/lib/pos/readerFee";
import { type CardPayment, type PosMethod, type PosOrderView, type SaleLine, type SalePayment, useCreateSale, useReaders, useStartCardPayment } from "./api";
import { CardPaymentDrawer } from "./CardPayment";
import { cash, Field, MoneyField, Row } from "./parts";
import { Receipt } from "./Receipt";

type Card = { amount_cents: number; reference: string };

/** The amounts people are likely to hand over: exact, then the next notes up. */
function quickCash(due: number) {
  const out = [due];
  for (const note of [500, 1000, 2000, 5000, 10000]) {
    const up = Math.ceil(due / note) * note;
    if (up > due && !out.includes(up)) out.push(up);
  }
  return out.slice(0, 4);
}

export function SoldDrawer({ order: sold, onClose }: { order: PosOrderView; onClose: () => void }) {
  const change = sold.payments.reduce((n, p) => n + (p.change_cents ?? 0), 0);
  return (
    <Drawer
      open
      onClose={onClose}
      title="Sale complete"
      subs={[`Sale #${sold.number}`]}
      footer={
        <Btn variant="primary" onClick={onClose}>
          New sale
        </Btn>
      }>
      {change ? (
        <div role="status" className="flex flex-col items-center gap-1 rounded-2xl bg-[#E7F6EE] p-5 text-[#145C34]">
          <span className="text-sm font-semibold">Change to give</span>
          <span className="font-display text-4xl font-bold tabular-nums">{cash(change)}</span>
        </div>
      ) : null}
      <Receipt order={sold} />
    </Drawer>
  );
}

export function PayDrawer({
  saleKey,
  lines,
  discount,
  total,
  onClose,
  onSold,
}: {
  saleKey: string;
  lines: SaleLine[];
  discount: PosDiscount | null;
  total: number;
  /** Must be stable (useCallback): Drawer moves focus when it changes. */
  onClose: () => void;
  onSold: () => void;
}) {
  const sell = useCreateSale();
  const [method, setMethod] = useState<PosMethod>("cash");
  const [cards, setCards] = useState<Card[]>([]);
  const [received, setReceived] = useState("");
  const [cardAmount, setCardAmount] = useState("");
  const [reference, setReference] = useState("");
  const [customer, setCustomer] = useState("");
  const [sold, setSold] = useState<PosOrderView | null>(null);
  const readers = useReaders().data?.items ?? [];
  const start = useStartCardPayment();
  const [readerId, setReaderId] = useState<string | null>(null);
  const [cashFirst, setCashFirst] = useState("");
  const [charging, setCharging] = useState<CardPayment | null>(null);
  const [stopped, setStopped] = useState<string | null>(null);
  const reader = readers.find((r) => r.id === readerId) ?? readers.find((r) => r.online !== false) ?? readers[0];
  const onPaid = useCallback(
    (order: PosOrderView) => {
      setSold(order);
      setCharging(null);
      onSold();
    },
    [onSold],
  );
  const onCancelled = useCallback((message: string | null) => {
    setCharging(null);
    setStopped(message ?? "Payment cancelled. The card wasn’t charged.");
  }, []);

  const byCard = cards.reduce((n, c) => n + c.amount_cents, 0);
  const left = total - byCard;
  const { due, rounding } = cashDue(total, byCard);
  const tendered = received.trim() ? parseMoney(received) : null;
  const amount = cardAmount.trim() ? parseMoney(cardAmount) : left;
  const cardError = amount == null ? "Enter an amount, like 12.50" : amount > left ? `That's more than the ${cash(left)} left to pay` : null;

  // Cash taken before the rest goes on the reader: exact, so there's no change or rounding.
  const cashPart = cashFirst.trim() ? parseMoney(cashFirst) : 0;
  const onReader = left - (cashPart ?? 0);
  const cashFirstError =
    cashPart == null || cashPart % 5 !== 0 ? "Enter an amount in steps of 5 cents" : onReader < READER_MIN_CENTS ? `Leave at least ${cash(READER_MIN_CENTS)} for the card` : null;

  const sale = (allCards: Card[], cashTendered: number | null, last: SalePayment[] = []) => ({
    idempotency_key: saleKey,
    lines,
    discount,
    total_cents: total,
    customer_name: customer.trim() || undefined,
    payments: [
      ...allCards.map((c) => ({ method: "external_card" as const, amount_cents: c.amount_cents, reference: c.reference || undefined })),
      ...last,
      ...(cashTendered == null ? [] : [{ method: "cash" as const, tendered_cents: cashTendered }]),
    ],
  });
  const charge = () => {
    if (!reader) return;
    setStopped(null);
    start.mutate({ reader_id: reader.id, sale: sale(cards, cashPart || null, [{ method: "reader_card", amount_cents: onReader }]) }, { onSuccess: setCharging });
  };
  const finish = (allCards: Card[], cashTendered: number | null) =>
    sell.mutate(sale(allCards, cashTendered),
      {
        onSuccess: (order) => {
          setSold(order);
          onSold();
        },
      },
    );

  if (sold) return <SoldDrawer order={sold} onClose={onClose} />;
  if (charging) return <CardPaymentDrawer key={charging.id} first={charging} onPaid={onPaid} onCancelled={onCancelled} />;

  const cardPart = !cardError && amount! < left;
  const addCard = () => {
    const next = [...cards, { amount_cents: amount!, reference: reference.trim() }];
    if (cardPart) {
      setCards(next);
      setCardAmount("");
      setReference("");
    } else finish(next, null);
  };
  const busy = sell.isPending || start.isPending;

  return (
    <Drawer
      open
      onClose={onClose}
      title={`Take ${cash(total)}`}
      footer={
        total === 0 ? (
          <Btn variant="primary" disabled={busy} onClick={() => finish([], null)}>
            {busy ? "Saving…" : "Finish sale"}
          </Btn>
        ) : method === "reader_card" ? (
          <Btn variant="primary" disabled={busy || !reader || !!cashFirstError} onClick={charge}>
            {start.isPending ? "Sending to the reader…" : cashFirstError ? "Charge card" : `Charge ${cash(onReader)} on the reader`}
          </Btn>
        ) : method === "cash" ? (
          <Btn variant="primary" disabled={busy || tendered == null || tendered < due} onClick={() => finish(cards, tendered)}>
            {busy ? "Saving…" : "Finish sale"}
          </Btn>
        ) : (
          <Btn variant="primary" disabled={busy || !!cardError || amount === 0} onClick={addCard}>
            {busy ? "Saving…" : cardPart ? `Add ${cash(amount!)} card payment` : "Card paid, finish sale"}
          </Btn>
        )
      }>
      {stopped ? <Notice tone="amber">{stopped}</Notice> : null}
      {start.isError ? <Notice tone="red">{start.error instanceof ApiError ? start.error.message : "We couldn’t reach WHA. Check your connection and press the button again; the card won’t be charged twice."}</Notice> : null}
      {sell.isError ? (
        <Notice tone="red">
          {sell.error instanceof ApiError
            ? sell.error.message
            : "We couldn’t reach WHA. Check your connection and press the button again; the sale won’t be recorded twice."}
        </Notice>
      ) : null}
      {total === 0 ? (
        <Notice>There’s nothing to pay on this sale.</Notice>
      ) : (
        <>
          {cards.length ? (
            <div className="flex flex-col gap-2 rounded-[14px] border border-wha-line p-4">
              {cards.map((c, i) => (
                <div key={i} className="flex items-center gap-2">
                  <div className="flex-1">
                    <Row k={`Card${c.reference ? ` · ${c.reference}` : ""}`} v={cash(c.amount_cents)} />
                  </div>
                  <button
                    type="button"
                    aria-label={`Remove the ${cash(c.amount_cents)} card payment`}
                    onClick={() => setCards(cards.filter((_, j) => j !== i))}
                    className="flex h-8 w-8 items-center justify-center rounded-full text-wha-muted hover:bg-[#F2F5FA] focus-visible:outline-2 focus-visible:outline-wha-blue">
                    <X size={16} aria-hidden="true" />
                  </button>
                </div>
              ))}
              <Row strong k="Left to pay" v={cash(left)} />
            </div>
          ) : null}
          <ChipChoice
            label="How are they paying?"
            value={method}
            onChange={setMethod}
            options={[
              ...(readers.length ? [{ value: "reader_card" as const, label: "Card reader" }] : []),
              { value: "cash", label: "Cash" },
              { value: "external_card", label: "Card on your terminal" },
            ]}
          />
          {method === "reader_card" ? (
            <div className="flex flex-col gap-4">
              {readers.length > 1 && reader ? (
                <ChipChoice label="Which reader?" value={reader.id} onChange={setReaderId} options={readers.map((r) => ({ value: r.id, label: r.online === false ? `${r.label} (offline)` : r.label }))} />
              ) : null}
              {reader?.online === false ? <Notice tone="amber">{reader.label} looks offline. Check it’s on and connected to the internet.</Notice> : null}
              <MoneyField label="Paid in cash first (optional)" value={cashFirst} onChange={(e) => setCashFirst(e.target.value)} error={cashFirstError} hint="To split the payment, take the cash, enter it here, and charge the rest to the card." />
            </div>
          ) : method === "cash" ? (
            <div className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5 rounded-[14px] bg-[#F7F9FE] p-4">
                <Row strong k="Cash due" v={cash(due)} />
                {rounding ? <Row k="Rounded to the nearest 5 cents" v={cash(rounding)} /> : null}
              </div>
              <div role="group" aria-label="Quick amounts" className="flex flex-wrap gap-2">
                {quickCash(due).map((c, i) => (
                  <Btn key={c} variant="ghost" onClick={() => setReceived((c / 100).toFixed(2))}>
                    {i === 0 ? "Exact" : cash(c)}
                  </Btn>
                ))}
              </div>
              <MoneyField
                label="Cash received"
                value={received}
                onChange={(e) => setReceived(e.target.value)}
                error={received.trim() ? (tendered == null ? "Enter an amount, like 50 or 50.00" : tendered < due ? `${cash(due - tendered)} short` : null) : null}
              />
              {tendered != null && tendered >= due ? <Row strong k="Change" v={cash(tendered - due)} /> : null}
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              <Notice>Take the payment on your own card terminal first, then record it here.</Notice>
              <MoneyField
                label="Card amount"
                value={cardAmount}
                onChange={(e) => setCardAmount(e.target.value)}
                placeholder={(left / 100).toFixed(2)}
                error={cardError}
                hint="Leave empty for the full amount, or enter part of it to split the payment."
              />
              <Field label="Terminal receipt number (optional)" maxLength={40} value={reference} onChange={(e) => setReference(e.target.value)} />
            </div>
          )}
        </>
      )}
      <Field label="Customer name for the receipt (optional)" maxLength={80} value={customer} onChange={(e) => setCustomer(e.target.value)} autoComplete="off" />
    </Drawer>
  );
}
