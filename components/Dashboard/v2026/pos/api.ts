"use client";
// Data for the register: /api/mobile/v1/businesses/:id/pos/*.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { PosBooking, PosCatalog, PosDay, PosOrderView, PosProductItem } from "@/server/lib/pos";
import type { PosDiscount } from "@/lib/pos/totals";
import { base, mobile, useBizId } from "../api";

export type { PosBooking, PosCatalog, PosDay, PosOrderView, PosProductItem };

const KEY = "pos";
const url = (id: string, path: string) => `${base(id)}/pos/${path}`;
const send = (method: string, body?: unknown): RequestInit => ({ method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });

export function usePosCatalog() {
  const id = useBizId();
  return useQuery({
    queryKey: [KEY, "catalog", id],
    queryFn: () => mobile<PosCatalog>(url(id!, "catalog")),
    enabled: !!id,
    staleTime: 60_000,
  });
}

/** Today's bookings with something to pay. */
export function usePosBookings() {
  const id = useBizId();
  return useQuery({
    queryKey: [KEY, "bookings", id],
    queryFn: () => mobile<{ items: PosBooking[] }>(url(id!, "bookings")).then((d) => d.items),
    enabled: !!id,
    refetchInterval: 60_000,
  });
}

/** One booking to take payment for; null when nothing is due on it. */
export function usePosBooking(bookingId: string | null) {
  const id = useBizId();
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
  const id = useBizId();
  return useQuery({
    queryKey: [KEY, "day", id, date],
    queryFn: () => mobile<PosDay>(url(id!, date ? `orders?date=${date}` : "orders")),
    enabled: !!id && enabled,
  });
}

export type SaleLine = { kind: "service" | "product" | "custom" | "booking"; id?: string; name?: string; unit_cents?: number; quantity: number; gst_free?: boolean };
export type SalePayment = { method: "cash"; tendered_cents: number } | { method: "external_card"; amount_cents: number; reference?: string };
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
    for (const key of [[KEY, "day"], [KEY, "bookings"], ["biz2026", "bookings"], ["biz2026", "booking"]]) qc.invalidateQueries({ queryKey: key });
  };
}

export function useCreateSale() {
  const id = useBizId();
  const qc = useQueryClient();
  const moved = useMoneyMoved();
  return useMutation({
    mutationFn: (sale: SaleInput) => mobile<{ order: PosOrderView }>(url(id!, "orders"), send("POST", sale)).then((d) => d.order),
    onSuccess: moved,
    // The price or booking may have changed: show the current ones.
    onError: () => {
      qc.invalidateQueries({ queryKey: [KEY, "catalog"] });
      moved();
    },
  });
}

export function useRefund(orderId: string) {
  const id = useBizId();
  return useMutation({
    mutationFn: (body: { key: string; amount_cents: number; method: "cash" | "external_card"; reason?: string }) =>
      mobile<{ order: PosOrderView }>(url(id!, `orders/${orderId}/refund`), send("POST", body)).then((d) => d.order),
    onSuccess: useMoneyMoved(),
  });
}

export function useEmailReceipt(orderId: string) {
  const id = useBizId();
  return useMutation({
    mutationFn: (email: string) => mobile<{ sent: true }>(url(id!, `orders/${orderId}/receipt`), send("POST", { email })),
  });
}

export type ProductInput = { name: string; price_cents: number; category: string; gst_free: boolean };

export function useProductMutations() {
  const id = useBizId();
  const qc = useQueryClient();
  const onSuccess = () => qc.invalidateQueries({ queryKey: [KEY, "catalog"] });
  return {
    save: useMutation({
      mutationFn: ({ productId, input }: { productId: string | null; input: ProductInput }) =>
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
