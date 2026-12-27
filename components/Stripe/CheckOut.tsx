// components/StripeCheckout.tsx
"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import {
  PaymentElement,
  useStripe,
  useElements,
  Elements,
} from "@stripe/react-stripe-js";
import { loadStripe } from "@stripe/stripe-js";
import { Loader2, Plus, Minus, ShieldCheck } from "lucide-react";
import { getPaymentIntentForQuantity } from "@/app/actions/stripe";
import { useSession } from "next-auth/react";

const stripePromise = loadStripe(
  process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY!,
);

const SERVICE_FEE = 0;
const SURCHARGE_PERCENT = 0.025;

function generateInvoiceNumber() {
  const ts = Date.now().toString(36).toUpperCase();
  const rand = Math.random().toString(36).substring(2, 5).toUpperCase();
  return `INV-${ts}-${rand}`;
}

function computeFees(ticketPrice: number, quantity: number) {
  const ticketTotal = ticketPrice * quantity;
  const orderTotal = ticketTotal + SERVICE_FEE;
  const surcharge = orderTotal * SURCHARGE_PERCENT;
  const totalToPay = orderTotal + surcharge;
  return {
    ticketTotal,
    serviceFee: SERVICE_FEE,
    orderTotal,
    surcharge,
    totalToPay,
  };
}

export default function StripeCheckout({
  dealId,
  price,
  onSuccess,
  onClose,
  setQuantity,
  quantity,
}: any) {
  const [clientSecret, setClientSecret] = useState("");
  const [fees, setFees] = useState(() => computeFees(price, quantity));
  const [initializing, setInitializing] = useState(true);
  const [updatingTotal, setUpdatingTotal] = useState(false);
  const [invoiceNumber] = useState(() => generateInvoiceNumber());
  const [elementsKey, setElementsKey] = useState(0);

  const elementsMountedRef = useRef(false);

  useEffect(() => {
    async function initIntent() {
      try {
        const res = await getPaymentIntentForQuantity(dealId, quantity);
        setClientSecret(res.clientSecret as string);
        setFees(computeFees(price, quantity));
        elementsMountedRef.current = true;
      } catch (err) {
        console.error(err);
      } finally {
        setInitializing(false);
      }
    }
    initIntent();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentionally mount-only; quantity changes are handled separately by onQuantityChange
  }, []);

  const onQuantityChange = useCallback(
    async (newQty: number) => {
      setQuantity(newQty);
      setUpdatingTotal(true);
      try {
        const res = await getPaymentIntentForQuantity(dealId, newQty);
        setClientSecret(res.clientSecret as string);
        setFees(computeFees(price, newQty));
        setElementsKey((prev) => prev + 1);
      } catch (err) {
        console.error(err);
      } finally {
        setUpdatingTotal(false);
      }
    },
    [dealId, price, setQuantity],
  );

  return (
    <div className="s26-overlay fixed inset-0 z-[1200] flex items-center justify-center bg-[rgba(3,19,39,0.55)] p-4 backdrop-blur-[6px]">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="deal-checkout-title"
        className="s26-pop w-full max-w-md overflow-hidden rounded-[30px] bg-white text-wha-navy shadow-[0_40px_100px_rgba(3,19,39,0.35)]"
        style={{ maxHeight: "90vh", overflowY: "auto" }}>
        <div className="p-6 border-b border-[#EDF0F6] bg-[#F7F9FE]">
          <div className="flex justify-between items-center mb-6">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-wha-green" aria-hidden="true" />
              <h2 id="deal-checkout-title" className="m-0 font-display text-2xl font-extrabold text-wha-navy">
                Secure Checkout
              </h2>
            </div>
            <button
              type="button"
              aria-label="Close checkout"
              onClick={onClose}
              className="s26-lift flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#E8EDF5] bg-white text-base leading-none text-wha-navy">
              ✕
            </button>
          </div>

          <div className="flex items-center justify-between p-3 rounded-[18px] border border-[#E8EDF5] bg-[#F7F9FE]">
            <span className="text-sm font-medium text-gray-500 ml-2">
              Number of Tickets
            </span>
            <div className="flex items-center gap-4">
              <button
                onClick={() => quantity > 1 && onQuantityChange(quantity - 1)}
                disabled={quantity <= 1}
                className="flex h-9 w-9 items-center justify-center rounded-full border border-wha-line bg-white hover:bg-wha-ice transition disabled:opacity-40">
                <Minus className="h-4 w-4" aria-hidden="true" />
                <span className="sr-only">One fewer</span>
              </button>
              <span className="text-lg font-bold w-4 text-center">
                {quantity}
              </span>
              <button
                onClick={() => onQuantityChange(quantity + 1)}
                className="flex h-9 w-9 items-center justify-center rounded-full border border-wha-line bg-white hover:bg-wha-ice transition">
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span className="sr-only">One more</span>
              </button>
            </div>
          </div>
        </div>

        <div className="p-6 space-y-6">
          {initializing ? (
            <div className="h-48 flex flex-col items-center justify-center gap-3">
              <Loader2 className="h-8 w-8 animate-spin text-wha-blue" />
              <p className="text-sm text-gray-400">Setting up payment...</p>
            </div>
          ) : (
            clientSecret && (
              <Elements
                key={`stripe-elements-singleton-${elementsKey}`}
                stripe={stripePromise}
                options={{
                  clientSecret,
                  appearance: { theme: "stripe" },
                }}>
                <InternalForm
                  fees={fees}
                  quantity={quantity}
                  price={price}
                  invoiceNumber={invoiceNumber}
                  onSuccess={onSuccess}
                  updatingTotal={updatingTotal}
                />
              </Elements>
            )
          )}
        </div>
      </div>
    </div>
  );
}

function InternalForm({
  fees,
  quantity,
  price,
  invoiceNumber,
  onSuccess,
  updatingTotal,
}: {
  fees: ReturnType<typeof computeFees>;
  quantity: number;
  price: number;
  invoiceNumber: string;
  onSuccess: (intentId: string, qty: number) => Promise<void>;
  updatingTotal: boolean;
}) {
  const stripe = useStripe();
  const elements = useElements();
  const { data } = useSession();
  const [isPaying, setIsPaying] = useState(false);

  const handlePay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stripe || !elements) return;

    setIsPaying(true);
    try {
      const { error, paymentIntent } = await stripe.confirmPayment({
        elements,
        redirect: "if_required",
        confirmParams: {
          payment_method_data: {
            billing_details: {
              name: data?.user?.name ?? "Guest",
              email: data?.user?.email ?? undefined,
              phone: data?.user?.phone_number ?? undefined,
              address: {
                line1: data?.user?.location ?? "",
                country: "AU",
                city: data?.user?.location ?? "Melbourne",
                state: data?.user?.location ?? "VIC",
                postal_code: data?.user?.location ?? "3000",
              },
            },
          },
        },
      });

      if (error) {
        alert(error.message);
        setIsPaying(false);
      } else if (paymentIntent?.status === "succeeded") {
        await onSuccess(paymentIntent.id, quantity);
      }
    } catch (err) {
      console.error(err);
      setIsPaying(false);
    }
  };

  return (
    <form onSubmit={handlePay} className="space-y-6">
      <PaymentElement
        options={{
          layout: "tabs",
          business: {
            name: "never",
          },
          fields: {
            billingDetails: {
              name: "auto",
              email: "never",
              phone: "never",
              address: "never",
            },
          },
        }}
      />

      <div className="rounded-2xl border border-gray-200 overflow-hidden text-sm">
        <div
          className="flex items-center justify-between px-4 py-3"
          style={{ backgroundColor: "#051e3a" }}>
          <span className="font-semibold text-white tracking-wide">
            Order Summary
          </span>
          <span className="text-xs text-blue-200 font-mono">
            {invoiceNumber}
          </span>
        </div>

        <div className="bg-gray-50 divide-y divide-gray-100">
          <div className="flex justify-between items-center px-4 py-3 text-gray-700">
            <span>
              Ticket × {quantity}
              <span className="text-gray-400 ml-1 text-xs">
                (${price} each)
              </span>
            </span>
            <span className="font-medium">${fees.ticketTotal.toFixed(2)}</span>
          </div>

          {/* Service fee */}
          <div className="flex justify-between items-center px-4 py-3 text-gray-700">
            <span>Service fee</span>
            <span className="font-medium">${fees.serviceFee.toFixed(2)}</span>
          </div>

          {/* Order Total — bold separator */}
          <div className="flex justify-between items-center px-4 py-3 font-semibold text-gray-900 bg-white border-t border-gray-200">
            <span>Order Total</span>
            <span>${fees.orderTotal.toFixed(2)}</span>
          </div>

          {/* Surcharge — below the line */}
          <div className="flex justify-between items-center px-4 py-2.5 text-gray-500 bg-gray-50">
            <span className="flex items-center gap-1">
              Card processing surcharge
              <span className="text-xs text-gray-400">(2.5%)</span>
            </span>
            <span>${fees.surcharge.toFixed(2)}</span>
          </div>

          {/* Total to Pay */}
          <div
            className="flex justify-between items-center px-4 py-3.5 font-bold text-white text-base"
            style={{ backgroundColor: "#051e3a" }}>
            <span>Total to Pay</span>
            <span>
              {updatingTotal ? (
                <Loader2 className="h-4 w-4 animate-spin inline" />
              ) : (
                `$${fees.totalToPay.toFixed(2)}`
              )}
            </span>
          </div>
        </div>
      </div>

      <button
        type="submit"
        disabled={isPaying || !stripe || updatingTotal}
        className="bg-wha-navy w-full text-white py-4 rounded-full font-bold text-lg shadow-lg hover:opacity-95 transition-all active:scale-[0.98] disabled:opacity-50 flex justify-center items-center gap-2">
        {isPaying ? (
          <Loader2 className="animate-spin" />
        ) : updatingTotal ? (
          <>
            <Loader2 className="animate-spin h-5 w-5" />
            Updating…
          </>
        ) : (
          `Pay $${fees.totalToPay.toFixed(2)}`
        )}
      </button>

      <p className="text-center text-xs text-gray-400 flex items-center justify-center gap-1">
        <ShieldCheck className="h-3.5 w-3.5 text-wha-green" aria-hidden="true" />
        Secured by Stripe · End-to-end encrypted
      </p>
    </form>
  );
}
