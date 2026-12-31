"use client";
// Data for the register: /api/mobile/v1/businesses/:id/pos/*.
import { createContext, useContext } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { PosBooking, PosCatalog, PosDay, PosOrderView, PosProductItem } from "@/server/lib/pos";
import type { CardPaymentView as CardPayment } from "@/server/lib/posCard";
import type { PosReaderItem, PosReaders } from "@/server/lib/posReaders";
import type { PosMethod } from "@/server/models/PosOrder.model";
import type { PosShifts, PosShiftView } from "@/server/lib/posShifts";
import type { StockMove } from "@/server/lib/posStock";
import type { PosDiscount } from "@/lib/pos/totals";
import { base, mobile, useBizId } from "../api";

export type { CardPayment, PosMethod, PosReaderItem, PosReaders, PosBooking, PosCatalog, PosDay, PosOrderView, PosProductItem, PosShifts, PosShiftView, StockMove };

/** The business on the staff register (/pos/:id), where the session is a person's own rather than the business's. */
export const PosBizContext = createContext<string | null>(null);

/** The business this register sells for. */
export function usePosBizId() {
  const here = useContext(PosBizContext);
  const acting = useBizId();
  return here ?? acting;
}

const KEY = "pos";
const url = (id: string, path: string) => `${base(id)}/pos/${path}`;
const send = (method: string, body?: unknown): RequestInit => ({ method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });

export function usePosCatalog() {
  const id = usePosBizId();
  return useQuery({
    queryKey: [KEY, "catalog", id],
    queryFn: () => mobile<PosCatalog>(url(id!, "catalog")),
    enabled: !!id,
    staleTime: 60_000,
  });
}

/** Today's bookings with something to pay. */
export function usePosBookings() {
  const id = usePosBizId();
  return useQuery({
    queryKey: [KEY, "bookings", id],
    queryFn: () => mobile<{ items: PosBooking[] }>(url(id!, "bookings")).then((d) => d.items),
    enabled: !!id,
    refetchInterval: 60_000,
  });
}

/** One booking to take payment for; null when nothing is due on it. */
export function usePosBooking(bookingId: string | null) {
  const id = usePosBizId();
  return useQuery({
    queryKey: [KEY, "booking", id, bookingId],
    queryFn: () => mobile<{ items: PosBooking[] }>(url(id!, `bookings?booking_id=${encodeURIComponent(bookingId!)}`)).then((d) => d.items[0] ?? null),
    enabled: !!id && !!bookingId,
    retry: false,
    staleTime: Infinity,
    gcTime: 0,
  });
}

/** A day's sales; null is today in the business's time zone. */
export function usePosDay(date: string | null, enabled: boolean) {
  const id = usePosBizId();
  return useQuery({
    queryKey: [KEY, "day", id, date],
    queryFn: () => mobile<PosDay>(url(id!, date ? `orders?date=${date}` : "orders")),
    enabled: !!id && enabled,
  });
}

export type SaleLine = { kind: "service" | "product" | "custom" | "booking"; id?: string; name?: string; unit_cents?: number; quantity: number; gst_free?: boolean };
export type SalePayment = { method: "cash"; tendered_cents: number } | { method: "external_card"; amount_cents: number; reference?: string } | { method: "reader_card"; amount_cents: number };
export type SaleInput = {
  idempotency_key: string;
  lines: SaleLine[];
  discount: PosDiscount | null;
  payments: SalePayment[];
  total_cents: number;
  customer_name?: string;
};

/** After money moves: the day's sales, what's due, and booking screens. */
function useMoneyMoved() {
  const qc = useQueryClient();
  return () => {
    for (const key of [[KEY, "card-open"], [KEY, "day"], [KEY, "bookings"], [KEY, "shifts"], [KEY, "catalog"], [KEY, "stock"], ["biz2026", "bookings"], ["biz2026", "booking"]]) qc.invalidateQueries({ queryKey: key });
  };
}

export function useCreateSale() {
  const id = usePosBizId();
  const moved = useMoneyMoved();
  return useMutation({
    mutationFn: (sale: SaleInput) => mobile<{ order: PosOrderView }>(url(id!, "orders"), send("POST", sale)).then((d) => d.order),
    onSuccess: moved,
    // The price or booking may have changed: show the current ones.
    onError: moved,
  });
}

export function useRefund(orderId: string) {
  const id = usePosBizId();
  return useMutation({
    mutationFn: (body: { key: string; amount_cents: number; method: PosMethod; reason?: string; restock?: { product_id: string; quantity: number }[] }) =>
      mobile<{ order: PosOrderView }>(url(id!, `orders/${orderId}/refund`), send("POST", body)).then((d) => d.order),
    onSuccess: useMoneyMoved(),
  });
}

export function useEmailReceipt(orderId: string) {
  const id = usePosBizId();
  return useMutation({
    mutationFn: (email: string) => mobile<{ sent: true }>(url(id!, `orders/${orderId}/receipt`), send("POST", { email })),
  });
}

export type ProductInput = { name: string; price_cents: number; category: string; gst_free: boolean; stock?: number; low_stock_at?: number | null; track_stock?: false };

export function useProductMutations() {
  const id = usePosBizId();
  const qc = useQueryClient();
  const onSuccess = () => qc.invalidateQueries({ queryKey: [KEY, "catalog"] });
  return {
    save: useMutation({
      mutationFn: ({ productId, input }: { productId: string | null; input: Partial<ProductInput> }) =>
        mobile(url(id!, productId ? `products/${productId}` : "products"), send(productId ? "PATCH" : "POST", input)),
      onSuccess,
    }),
    remove: useMutation({
      mutationFn: (productId: string) => mobile(url(id!, `products/${productId}`), send("DELETE")),
      onSuccess,
    }),
  };
}

export const useCatalogRefresh = () => {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: [KEY, "catalog"] });
};

// ---------------------------------------------------------------- stock

export function useStockHistory(productId: string) {
  const id = usePosBizId();
  return useQuery({
    queryKey: [KEY, "stock", id, productId],
    queryFn: () => mobile<{ items: StockMove[] }>(url(id!, `products/${productId}/stock`)).then((d) => d.items),
    enabled: !!id,
  });
}

export function useAdjustStock(productId: string) {
  const id = usePosBizId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { key: string; kind: "received" | "removed" | "count"; quantity: number; note?: string }) =>
      mobile<{ product: PosProductItem }>(url(id!, `products/${productId}/stock`), send("POST", body)),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: [KEY, "catalog"] });
      qc.invalidateQueries({ queryKey: [KEY, "stock"] });
    },
  });
}

// ---------------------------------------------------------------- shifts

export function usePosShifts() {
  const id = usePosBizId();
  return useQuery({
    queryKey: [KEY, "shifts", id],
    queryFn: () => mobile<PosShifts>(url(id!, "shifts")),
    enabled: !!id,
    refetchInterval: 60_000,
  });
}

function useShiftMutation<B>(path: (body: B) => string, body: (b: B) => unknown) {
  const id = usePosBizId();
  const qc = useQueryClient();
  // Refresh on errors too: someone else may have opened or closed the shift.
  const refresh = () => qc.invalidateQueries({ queryKey: [KEY, "shifts"] });
  return useMutation({
    mutationFn: (b: B) => mobile<{ shift: PosShiftView }>(url(id!, path(b)), send("POST", body(b))).then((d) => d.shift),
    onSuccess: refresh,
    onError: refresh,
  });
}

export const useOpenShift = () => useShiftMutation<{ float_cents: number }>(() => "shifts", (b) => b);
export const useMoveCash = (shiftId: string) =>
  useShiftMutation<{ key: string; type: "in" | "out"; amount_cents: number; reason: string }>(() => `shifts/${shiftId}/cash`, (b) => b);
export const useCloseShift = (shiftId: string) =>
  useShiftMutation<{ counted_cents: number; note?: string }>(() => `shifts/${shiftId}/close`, (b) => b);

// ---------------------------------------------------------------- card readers

export function useReaders() {
  const id = usePosBizId();
  return useQuery({
    queryKey: [KEY, "readers", id],
    queryFn: () => mobile<PosReaders>(url(id!, "readers")),
    enabled: !!id,
    staleTime: 30_000,
  });
}

export function useAddReader() {
  const id = usePosBizId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { registration_code: string; label: string; address?: { line1: string; city: string; state: string; postal_code: string } }) => mobile(url(id!, "readers"), send("POST", body)),
    onSuccess: () => qc.invalidateQueries({ queryKey: [KEY, "readers"] }),
  });
}

export function useRemoveReader() {
  const id = usePosBizId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (readerId: string) => mobile(url(id!, `readers/${readerId}`), send("DELETE")),
    onSuccess: () => qc.invalidateQueries({ queryKey: [KEY, "readers"] }),
  });
}

/** Payments left open when a register was closed. Asking also records any that were paid. */
export function useOpenCardPayments() {
  const id = usePosBizId();
  return useQuery({
    queryKey: [KEY, "card-open", id],
    queryFn: () => mobile<{ items: CardPayment[] }>(url(id!, "card-payments")).then((d) => d.items),
    enabled: !!id,
    refetchOnWindowFocus: false,
  });
}

export function useStartCardPayment() {
  const id = usePosBizId();
  return useMutation({
    mutationFn: (body: { reader_id: string; sale: SaleInput }) => mobile<{ payment: CardPayment }>(url(id!, "card-payments"), send("POST", body)).then((d) => d.payment),
    onError: useMoneyMoved(),
  });
}

const cardKey = (id: string | null, paymentId: string) => [KEY, "card", id, paymentId];

/** Watch a payment every 2 seconds until it's settled. */
export function useCardPayment(first: CardPayment) {
  const id = usePosBizId();
  const moved = useMoneyMoved();
  return useQuery({
    queryKey: cardKey(id, first.id),
    queryFn: async () => {
      const { payment } = await mobile<{ payment: CardPayment }>(url(id!, `card-payments/${first.id}`));
      if (payment.status === "paid" || payment.status === "cancelled") moved();
      return payment;
    },
    initialData: first,
    enabled: !!id,
    retry: false,
    refetchInterval: (q) => (q.state.data?.status === "waiting" ? 2000 : false),
    refetchIntervalInBackground: true,
  });
}

export function useCardPaymentAction(paymentId: string) {
  const id = usePosBizId();
  const qc = useQueryClient();
  const moved = useMoneyMoved();
  return useMutation({
    mutationFn: async (what: "cancel" | "retry" | "tap" | "decline") => {
      // A check already on its way would bring back the state from before this.
      await qc.cancelQueries({ queryKey: cardKey(id, paymentId) });
      const test = what === "tap" || what === "decline";
      return (await mobile<{ payment: CardPayment }>(url(id!, `card-payments/${paymentId}/${test ? "test-tap" : what}`), send("POST", test ? { decline: what === "decline" } : {}))).payment;
    },
    onSuccess: (payment) => {
      qc.setQueryData(cardKey(id, paymentId), payment);
      moved();
    },
    onError: () => qc.invalidateQueries({ queryKey: cardKey(id, paymentId) }),
  });
}
