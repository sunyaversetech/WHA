"use client";

// Payment methods: the person's saved cards, kept by Stripe.
//   list     GET    /api/mobile/v1/me/payment-methods
//   remove   DELETE /api/mobile/v1/me/payment-methods/[pmId]
//   default  POST   /api/mobile/v1/me/payment-methods/[pmId]/default
//   add      POST   /api/mobile/v1/me/payment-methods/setup -> SetupIntent,
//            confirmed here with Stripe's Payment Element.
// All of them accept the website session.

import { useMemo, useState } from "react";
import { loadStripe, type Stripe } from "@stripe/stripe-js";
import {
  Elements,
  PaymentElement,
  useElements,
  useStripe,
} from "@stripe/react-stripe-js";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { AccountPageTitle } from "./AccountShell";
import {
  AccountApiError,
  accountKeys,
  createCardSetup,
  useMakeDefaultCard,
  usePaymentMethods,
  useRemoveCard,
  type SavedCard,
} from "./account-api";

const BRAND: Record<string, string> = {
  visa: "Visa",
  mastercard: "Mastercard",
  amex: "American Express",
  discover: "Discover",
  diners: "Diners Club",
  jcb: "JCB",
  unionpay: "UnionPay",
  eftpos_au: "eftpos",
};

const WALLET: Record<string, string> = {
  apple_pay: "Apple Pay",
  google_pay: "Google Pay",
  link: "Link",
};

const stripePromises = new Map<string, Promise<Stripe | null>>();
function stripeFor(key: string) {
  let p = stripePromises.get(key);
  if (!p) {
    p = loadStripe(key);
    stripePromises.set(key, p);
  }
  return p;
}

function CardRow({ card }: { card: SavedCard }) {
  const remove = useRemoveCard();
  const makeDefault = useMakeDefaultCard();
  const [confirm, setConfirm] = useState(false);
  const brand = BRAND[card.brand] ?? card.brand.replace(/_/g, " ");
  const label = `${brand} ending ${card.last4}`;
  const exp = `${String(card.exp_month).padStart(2, "0")}/${String(card.exp_year).slice(-2)}`;

  return (
    <li className="flex flex-wrap items-center gap-3.5 rounded-[22px] border border-wha-line bg-white p-5">
      <span
        aria-hidden="true"
        className="flex h-[38px] w-14 shrink-0 items-center justify-center rounded-lg bg-wha-navy font-label text-[11px] text-white uppercase">
        {card.brand === "eftpos_au" ? "EFTPOS" : card.brand.slice(0, 4)}
      </span>
      <span className="flex min-w-[160px] flex-1 flex-col">
        <span className="font-bold">{label}</span>
        <span className="text-[13px] text-wha-muted">
          Expires {exp}
          {card.default && " · default"}
          {card.wallet && WALLET[card.wallet] && ` · via ${WALLET[card.wallet]}`}
        </span>
      </span>
      <span className="flex gap-2">
        {!card.default && (
          <button
            type="button"
            disabled={makeDefault.isPending}
            onClick={() =>
              makeDefault.mutate(card.id, {
                onSuccess: () => toast.success(`${label} is now your default card`),
                onError: (e) => toast.error(e.message),
              })
            }
            className="h-11 rounded-full px-4 text-sm font-bold text-wha-blue-dark hover:bg-wha-ice-2 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wha-blue">
            Make default
          </button>
        )}
        {!confirm ? (
          <button
            type="button"
            onClick={() => setConfirm(true)}
            aria-label={`Remove ${label}`}
            className="h-11 rounded-full border-[1.5px] border-wha-navy bg-white px-[18px] font-bold text-wha-navy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wha-blue focus-visible:ring-offset-2">
            Remove
          </button>
        ) : (
          <>
            <button
              type="button"
              onClick={() => setConfirm(false)}
              className="h-11 rounded-full px-4 text-sm font-bold text-wha-ink-2 hover:bg-wha-page focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wha-blue">
              Keep
            </button>
            <button
              type="button"
              disabled={remove.isPending}
              onClick={() =>
                remove.mutate(card.id, {
                  onSuccess: () => toast.success(`${label} removed`),
                  onError: (e) => {
                    toast.error(e.message);
                    setConfirm(false);
                  },
                })
              }
              className="h-11 rounded-full bg-wha-navy px-[18px] font-bold text-white disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wha-blue focus-visible:ring-offset-2">
              {remove.isPending ? "Removing…" : "Yes, remove"}
            </button>
          </>
        )}
      </span>
    </li>
  );
}

function AddCardForm({ onDone }: { onDone: () => void }) {
  const stripe = useStripe();
  const elements = useElements();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stripe || !elements) return;
    setSaving(true);
    setError(null);
    const { error: err } = await stripe.confirmSetup({
      elements,
      redirect: "if_required",
      confirmParams: {
        return_url: `${window.location.origin}/dashboard/payment-methods`,
      },
    });
    setSaving(false);
    if (err) {
      setError(err.message ?? "Your card couldn't be saved.");
      return;
    }
    onDone();
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <PaymentElement options={{ layout: "tabs" }} />
      {error && (
        <p role="alert" className="m-0 text-sm font-semibold text-red-700">
          {error}
        </p>
      )}
      <button
        type="submit"
        disabled={!stripe || saving}
        className="h-[52px] rounded-full bg-wha-navy px-6 text-[15px] font-bold text-white disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wha-blue focus-visible:ring-offset-2">
        {saving ? "Saving…" : "Save card"}
      </button>
    </form>
  );
}

function AddCardDialog({
  setup,
  onClose,
  onSaved,
}: {
  setup: { clientSecret: string; key: string };
  onClose: () => void;
  onSaved: () => void;
}) {
  const stripePromise = useMemo(() => stripeFor(setup.key), [setup.key]);
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] w-[calc(100%-32px)] max-w-[480px] gap-4 overflow-y-auto rounded-[30px] border-0 bg-white p-7 font-sans text-wha-navy shadow-[0_40px_100px_rgba(3,19,39,0.35)] sm:max-w-[480px]">
        <div className="flex flex-col gap-1 pr-8">
          <DialogTitle className="font-display text-2xl font-extrabold">
            Add a card
          </DialogTitle>
          <DialogDescription className="text-sm text-wha-ink-2">
            Your card is stored securely by Stripe. WHA never sees the full
            number.
          </DialogDescription>
        </div>
        <Elements
          stripe={stripePromise}
          options={{
            clientSecret: setup.clientSecret,
            appearance: {
              theme: "stripe",
              variables: {
                colorPrimary: "#3771db",
                colorText: "#051e3a",
                borderRadius: "14px",
              },
            },
          }}>
          <AddCardForm onDone={onSaved} />
        </Elements>
      </DialogContent>
    </Dialog>
  );
}

export default function AccountPayment() {
  const { data: cards, isLoading, error, refetch } = usePaymentMethods();
  const queryClient = useQueryClient();
  const [starting, setStarting] = useState(false);
  const [setup, setSetup] = useState<{ clientSecret: string; key: string } | null>(null);

  const unavailable =
    error instanceof AccountApiError && error.code === "PAYMENTS_UNAVAILABLE";

  const startAdd = async () => {
    setStarting(true);
    try {
      const s = await createCardSetup();
      const key = s.publishable_key || process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY;
      if (!key || !s.setup_intent_client_secret) {
        throw new Error("Adding cards isn't available right now.");
      }
      setSetup({ clientSecret: s.setup_intent_client_secret, key });
    } catch (e: any) {
      toast.error(
        e instanceof AccountApiError && e.code === "GUEST_ACCOUNT"
          ? "Create an account to save cards."
          : e.message,
      );
    } finally {
      setStarting(false);
    }
  };

  return (
    <section className="flex flex-col gap-3.5" aria-labelledby="payment-title">
      <div className="mb-1.5">
        <AccountPageTitle
          id="payment-title"
          description="Cards you save here are offered at checkout in the WHA app.">
          Payment methods
        </AccountPageTitle>
      </div>

      {isLoading ? (
        <ul className="flex flex-col gap-3.5" aria-busy="true" aria-label="Loading">
          {[0, 1].map((i) => (
            <li key={i} className="h-[82px] animate-pulse rounded-[22px] border border-wha-line bg-white" />
          ))}
        </ul>
      ) : unavailable ? (
        <p className="m-0 rounded-[22px] border border-wha-line bg-white p-5 text-wha-ink-2">
          Saved cards aren&apos;t available right now. You can still pay by card
          when you book.
        </p>
      ) : error ? (
        <p role="alert" className="m-0 text-wha-muted">
          We couldn&apos;t load your cards.{" "}
          <button
            type="button"
            onClick={() => refetch()}
            className="font-bold text-wha-blue-dark underline underline-offset-2">
            Try again
          </button>
        </p>
      ) : cards && cards.length > 0 ? (
        <ul className="flex flex-col gap-3.5">
          {cards.map((c) => (
            <CardRow key={c.id} card={c} />
          ))}
        </ul>
      ) : (
        <p className="m-0 text-wha-muted">
          No saved cards yet. Add one to check out faster.
        </p>
      )}

      {!unavailable && !isLoading && (
        <button
          type="button"
          onClick={startAdd}
          disabled={starting}
          className="inline-flex h-[52px] items-center justify-center gap-2.5 self-start rounded-full bg-wha-navy px-[26px] text-[15px] font-bold text-white transition-transform hover:-translate-y-0.5 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wha-blue focus-visible:ring-offset-2">
          {starting ? "Opening…" : "Add a card"}
        </button>
      )}

      {setup && (
        <AddCardDialog
          setup={setup}
          onClose={() => setSetup(null)}
          onSaved={() => {
            setSetup(null);
            toast.success("Card saved");
            queryClient.invalidateQueries({ queryKey: accountKeys.cards });
          }}
        />
      )}
    </section>
  );
}
