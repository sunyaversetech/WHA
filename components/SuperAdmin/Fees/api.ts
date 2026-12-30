"use client";

// Data hooks for Fees & plans (/api/super-admin/fees/**).

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { FeeInvoiceDetail, FeeInvoiceSummary } from "@/server/lib/feeInvoices";

export type { FeeInvoiceDetail, FeeInvoiceSummary };

export type PaidTotals = { payouts: number; sales: number; fees: number };

export type FeesSummary = {
  plan: {
    key: string;
    name: string;
    business_limit: number;
    wha_fee_percent: number;
    ticket_fee_per_ticket: number;
    card_surcharge_percent: number;
  };
  totals: {
    month: string;
    this_month: PaidTotals;
    all_time: PaidTotals;
    take_rate_percent: number | null;
    invoices: { count: number; fees: number; gst_included: number };
    special_rates_in_force: number;
  };
  company: { legal_name: string; abn: string; gst_registered: boolean; ready: boolean };
};

export type RateStatus = "scheduled" | "active" | "ended";

export type SpecialRate = {
  id: string;
  business_id: string;
  business_name: string;
  rate: number;
  rate_percent: number;
  reason: string;
  starts_at: string;
  ends_at: string | null;
  last_day: string | null;
  status: RateStatus;
  created_by_name: string;
  created_at: string | null;
  ended_early_at: string | null;
  ended_by_name: string;
};

export type RatesPage = {
  data: SpecialRate[];
  page: number;
  per_page: number;
  total: number;
  total_pages: number;
  default_fee_percent: number;
};

export type BusinessMatch = {
  id: string;
  name: string;
  city: string | null;
  status: string | null;
  current_fee_percent: number;
  has_special_rate: boolean;
};

export type AddRateBody = { business_id: string; rate: number; reason: string; starts_on?: string; ends_on?: string };

export type InvoicesPage = {
  data: FeeInvoiceSummary[];
  totals: { count: number; fee_total: number; gst_included: number };
  page: number;
  per_page: number;
  total: number;
  total_pages: number;
};

export type GenerateResult = {
  data: { month: string; created: number; already_issued: number; no_fee: number; fee_total: number; numbers: string[] };
  message: string;
};

export const aud = (v: number) => `A$${v.toLocaleString("en-AU", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** "2026-07" → "July 2026". */
export function monthLabel(month: string): string {
  const [y, m] = month.split("-").map(Number);
  if (!y || !m) return month;
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-AU", { month: "long", year: "numeric", timeZone: "UTC" });
}

/** "2026-07-31" → "31 Jul 2026". */
export function dayLabel(ymd: string | null | undefined): string {
  if (!ymd) return "—";
  const [y, m, d] = ymd.slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return ymd;
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

const FEES_KEY = ["super-admin", "fees"] as const;

/** Reads a JSON response and throws the route's own message on failure. */
export async function send<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    credentials: "same-origin",
    headers: init?.body ? { "Content-Type": "application/json", Accept: "application/json" } : { Accept: "application/json" },
    cache: "no-store",
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new Error((json && typeof json.error === "string" && json.error) || `Request failed (${res.status})`);
  return json as T;
}

export function useFeesSummary() {
  return useQuery({
    queryKey: [...FEES_KEY, "summary"],
    queryFn: () => send<{ data: FeesSummary }>("/api/super-admin/fees").then((r) => r.data),
  });
}

export function useSpecialRates(params: { status: "current" | "ended"; page: number; perPage: number }, enabled = true) {
  const qs = new URLSearchParams({ status: params.status, page: String(params.page), per_page: String(params.perPage) });
  return useQuery({
    queryKey: [...FEES_KEY, "rates", params],
    queryFn: () => send<RatesPage>(`/api/super-admin/fees/overrides?${qs.toString()}`),
    placeholderData: keepPreviousData,
    enabled,
  });
}

export function findBusinesses(q: string) {
  return send<{ data: BusinessMatch[] }>(`/api/super-admin/fees/businesses?q=${encodeURIComponent(q)}`).then((r) => r.data);
}

export function useAddRate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: AddRateBody) => send<{ data: SpecialRate; message: string }>("/api/super-admin/fees/overrides", { method: "POST", body: JSON.stringify(body) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: FEES_KEY }),
  });
}

export function useEndRate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => send<{ data: { id: string }; message: string }>(`/api/super-admin/fees/overrides/${id}/end`, { method: "POST" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: FEES_KEY }),
  });
}

export function useInvoices(params: { month: string; search: string; page: number; perPage: number }, enabled = true) {
  const qs = new URLSearchParams({ page: String(params.page), per_page: String(params.perPage) });
  if (params.month) qs.set("month", params.month);
  if (params.search) qs.set("search", params.search);
  return useQuery({
    queryKey: [...FEES_KEY, "invoices", params],
    queryFn: () => send<InvoicesPage>(`/api/super-admin/fees/invoices?${qs.toString()}`),
    placeholderData: keepPreviousData,
    enabled,
  });
}

export function useGenerateInvoices() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (month: string) => send<GenerateResult>("/api/super-admin/fees/invoices/generate", { method: "POST", body: JSON.stringify({ month }) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: FEES_KEY }),
  });
}

export function useAdminInvoice(id: string) {
  return useQuery({
    queryKey: [...FEES_KEY, "invoice", id],
    queryFn: () => send<{ data: FeeInvoiceDetail }>(`/api/super-admin/fees/invoices/${id}`).then((r) => r.data),
    retry: false,
  });
}
