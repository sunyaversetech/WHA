"use client";
// Waiting for a card on a reader. The server records the sale once Stripe
// says it's paid, so this only watches, tries again or cancels.
import { useCallback, useEffect, useRef } from "react";
import { CreditCard } from "lucide-react";
import { Btn, Drawer, Notice } from "../ui";
import { type CardPayment, type PosOrderView, useCardPayment, useCardPaymentAction } from "./api";
import { cash } from "./parts";

export function CardPaymentDrawer({ first, onPaid, onCancelled }: { first: CardPayment; onPaid: (o: PosOrderView) => void; onCancelled: (message: string | null) => void }) {
  const { data: p = first, isError } = useCardPayment(first);
  const act = useCardPaymentAction(first.id);
  const done = useRef(false);

  useEffect(() => {
    if (done.current) return;
    if (p.status === "paid" && p.order) {
      done.current = true;
      onPaid(p.order);
    } else if (p.status === "cancelled") {
      done.current = true;
      onCancelled(p.message);
    }
  }, [p, onPaid, onCancelled]);

  // Closing means cancelling: a payment is never left on the reader unseen.
  const { mutate } = act;
  const cancel = useCallback(() => mutate("cancel"), [mutate]);
  const waiting = p.status === "waiting";
  return (
    <Drawer
      open
      onClose={cancel}
      title={`Card payment ${cash(p.amount_cents)}`}
      subs={[p.reader_label]}
      footer={
        <>
          <Btn disabled={act.isPending} onClick={cancel}>
            {act.isPending && act.variables === "cancel" ? "Cancelling…" : "Cancel payment"}
          </Btn>
          {p.status === "failed" ? (
            <Btn variant="primary" disabled={act.isPending} onClick={() => mutate("retry")}>
              Try again
            </Btn>
          ) : null}
        </>
      }>
      {act.isError ? <Notice tone="amber">{act.error.message}</Notice> : null}
      {isError ? <Notice tone="amber">We can’t reach WHA right now. Keep this open: if the card is charged, the sale will still be recorded.</Notice> : null}
      <div role="status" className="flex flex-col items-center gap-3 rounded-2xl bg-[#F7F9FE] px-5 py-10 text-center">
        <CreditCard size={36} aria-hidden="true" className={waiting ? "text-wha-blue motion-safe:animate-pulse" : "text-wha-muted"} />
        <span className="font-display text-xl font-bold text-wha-navy">{waiting ? "Ask them to tap, insert or swipe" : p.status === "failed" ? "Not paid" : "One moment…"}</span>
        <span className="text-sm text-wha-ink-2">{waiting ? `${cash(p.amount_cents)} is showing on ${p.reader_label}.` : p.message}</span>
      </div>
      {p.test_mode && waiting ? (
        <Notice>
          <span className="flex flex-col gap-2.5">
            Practice mode: no real card is charged. With a simulated reader, pretend to tap a card.
            <span className="flex flex-wrap gap-2">
              <Btn size="sm" disabled={act.isPending} onClick={() => mutate("tap")}>
                Tap a card that works
              </Btn>
              <Btn size="sm" disabled={act.isPending} onClick={() => mutate("decline")}>
                Tap a card that’s declined
              </Btn>
            </span>
          </span>
        </Notice>
      ) : null}
    </Drawer>
  );
}
