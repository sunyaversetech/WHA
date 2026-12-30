"use client";
// The widget's card form. Cards (and card wallets) only, and
// redirect: "if_required", so the bank's extra check opens over the form and
// the customer never leaves the website the widget is on.
import { useState } from "react";
import { Elements, PaymentElement, useElements, useStripe } from "@stripe/react-stripe-js";
import { loadStripe, type Stripe } from "@stripe/stripe-js";
import { Lock } from "lucide-react";

let stripePromise: Promise<Stripe | null> | null = null;
const getStripe = () => (stripePromise ??= loadStripe(process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY ?? ""));

type Props = {
  clientSecret: string;
  amount: string;
  billing: { name: string; email: string; phone: string };
  /** True while the booking is being saved after the card went through. */
  busy: boolean;
  onPaid: () => void;
  onError: (message: string) => void;
};

function cssVar(name: string, fallback: string) {
  if (typeof document === "undefined") return fallback;
  const el = document.querySelector<HTMLElement>("[data-wha-embed]");
  return (el && getComputedStyle(el).getPropertyValue(name).trim()) || fallback;
}

export default function EmbedPayment(props: Props) {
  const [appearance] = useState(() => {
    const bg = cssVar("--e-bg", "#ffffff");
    return {
      theme: (bg.toLowerCase() === "#ffffff" ? "stripe" : "night") as "stripe" | "night",
      variables: {
        colorPrimary: cssVar("--e-text", "#0b1b33"),
        colorBackground: bg,
        colorText: cssVar("--e-text", "#0b1b33"),
        colorDanger: cssVar("--e-danger", "#b42318"),
        borderRadius: "12px",
        fontSizeBase: "15px",
      },
    };
  });
  return (
    <Elements stripe={getStripe()} options={{ clientSecret: props.clientSecret, appearance }}>
      <Form {...props} />
    </Elements>
  );
}

function Form({ amount, billing, busy, onPaid, onError }: Props) {
  const stripe = useStripe();
  const elements = useElements();
  const [paying, setPaying] = useState(false);
  const [ready, setReady] = useState(false);

  const pay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stripe || !elements || paying || busy) return;
    setPaying(true);
    try {
      const { error, paymentIntent } = await stripe.confirmPayment({
        elements,
        redirect: "if_required",
        confirmParams: {
          payment_method_data: {
            billing_details: { name: billing.name.trim(), email: billing.email.trim(), phone: billing.phone.trim() },
          },
        },
      });
      if (error) {
        onError(error.message ?? "The payment didn't go through. Please try again.");
        setPaying(false);
        return;
      }
      // "requires_capture": the business confirms bookings, so the card is held, not charged yet.
      if (paymentIntent?.status === "succeeded" || paymentIntent?.status === "requires_capture") {
        onPaid();
        return;
      }
      onError("The payment wasn't completed. Please try again.");
      setPaying(false);
    } catch {
      onError("The payment didn't go through. Please try again.");
      setPaying(false);
    }
  };

  const working = paying || busy;
  return (
    <form onSubmit={pay} className="flex flex-col gap-3.5">
      <PaymentElement
        onReady={() => setReady(true)}
        options={{ layout: "tabs", fields: { billingDetails: { name: "never", email: "never", phone: "never" } } }}
      />
      <button
        type="submit"
        disabled={!stripe || !ready || working}
        className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full border border-[color-mix(in_srgb,var(--e-text)_22%,transparent)] bg-[var(--e-primary)] px-5 text-sm font-bold text-[var(--e-on-primary)] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50">
        <Lock size={15} aria-hidden="true" />
        {busy ? "Confirming your booking…" : paying ? "Processing…" : `Pay ${amount}`}
      </button>
      <p className="m-0 text-center text-xs text-[var(--e-muted)]">Payments are handled securely by Stripe.</p>
    </form>
  );
}
