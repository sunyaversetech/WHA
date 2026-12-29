"use client";

// Data hooks for the Rewards points section (/api/super-admin/rewards).

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

export type LedgerKind = "earn" | "spend" | "adjustment";
export type LedgerState = "pending" | "landed" | "void" | "held" | "spent" | "released";

export type LedgerTotals = {
  issued: number;
  spent: number;
  pending: number;
  outstanding: number;
  outstanding_value: number;
  holders: number;
};

export type LedgerEntry = {
  id: string;
  customer: { id: string; name: string | null; email: string | null; image: string | null } | null;
  user_id: string;
  kind: "earn" | "spend";
  adjustment: boolean;
  status: string;
  state: LedgerState;
  points: number;
  title: string;
  sub: string | null;
  source_type: string;
  note: string | null;
  adjusted_by: { id: string; name: string | null; email: string | null } | null;
  created_at: string;
  lands_at: string | null;
};

export type LedgerPage = {
  totals: LedgerTotals;
  data: LedgerEntry[];
  page: number;
  per_page: number;
  total: number;
  total_pages: number;
};

export type PointsCustomer = {
  id: string;
  name: string | null;
  email: string;
  image: string | null;
  category: string | null;
  balance: number;
  pending: number;
  balance_value: number;
};

export type AdjustBody = { user_id: string; points: number; reason: string };
export type AdjustResult = {
  data: { entry_id: string; user_id: string; points: number; balance: number; pending: number; balance_value: number };
  message: string;
};

export const aud = (v: number) => `A$${v.toLocaleString("en-AU", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const REWARDS_KEY = ["super-admin", "rewards"] as const;

/** Reads a JSON response and throws the route's own message on failure. */
async function send<T>(url: string, init?: RequestInit): Promise<T> {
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

export function useLedger(params: { search: string; kind: LedgerKind | ""; page: number; perPage: number }) {
  const qs = new URLSearchParams({ page: String(params.page), per_page: String(params.perPage) });
  if (params.search) qs.set("search", params.search);
  if (params.kind) qs.set("kind", params.kind);
  return useQuery({
    queryKey: [...REWARDS_KEY, "ledger", params],
    queryFn: () => send<LedgerPage>(`/api/super-admin/rewards?${qs.toString()}`),
    // Keep the last page on screen while the next one loads.
    placeholderData: keepPreviousData,
  });
}

/** Looks up one account by its exact email, with its points. */
export function findPointsCustomer(email: string) {
  return send<{ data: PointsCustomer }>(`/api/super-admin/rewards/customer?email=${encodeURIComponent(email)}`).then((r) => r.data);
}

export function useAdjustPoints() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: AdjustBody) => send<AdjustResult>("/api/super-admin/rewards/adjust", { method: "POST", body: JSON.stringify(body) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: REWARDS_KEY }),
  });
}
