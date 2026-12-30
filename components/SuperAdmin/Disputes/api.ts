"use client";

// Data hooks for Refunds & disputes (/api/super-admin/disputes).

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

export type CaseTab = "open" | "waiting" | "resolved";
export type CaseKind = "refund_request" | "chargeback";
export type Decision = "full_refund" | "partial_refund" | "no_refund";

export type CaseRow = {
  id: string;
  case_number: string;
  kind: CaseKind;
  status: CaseTab;
  waiting_on: "customer" | "business" | null;
  customer: { id: string; name: string | null; email: string | null; image: string | null } | null;
  business: { id: string; name: string | null; image: string | null } | null;
  subject: { type: "booking" | "ticket"; id: string; ref: string | null } | null;
  amount: number;
  currency: string;
  reason: string | null;
  decision: string | null;
  opened_at: string;
  deadline: string | null;
  resolved_at: string | null;
};

export type CasePage = {
  counts: Record<CaseTab, number>;
  data: CaseRow[];
  page: number;
  per_page: number;
  total: number;
  total_pages: number;
};

export type CaseMessage = {
  id: string;
  from: "customer" | "business" | "admin" | "system";
  to: "customer" | "business" | "internal" | null;
  author_name: string | null;
  text: string;
  at: string;
};

export type BookingFacts = {
  type: "booking";
  id: string;
  ref: string;
  title: string;
  when: string | null;
  status: string;
  payment_status: string;
  price: number;
  paid_in_app: boolean;
  amount_paid: number;
  due_at_venue: number;
  points_used: number;
  refunded: number;
  points_returned: number;
  refund_error: string | null;
  settled_at: string | null;
  cancelled_by: string | null;
  cancel_fee: number;
  paid_out: boolean;
  payment_intent_id: string | null;
  created_at: string | null;
};

export type TicketFacts = {
  type: "ticket";
  id: string;
  ref: string;
  title: string;
  when: string | null;
  status: string;
  tickets: number;
  checked_in: number;
  total: number;
  ticket_total: number;
  fees: number;
  points_used: number;
  refunded: number;
  refund_error: string | null;
  paid_out: boolean;
  payment_intent_id: string | null;
  created_at: string | null;
};

/** What a refund decision would do: make the refund now, or only record it. */
export type RefundPlan =
  | { auto: true; via: "settleCancelled" | "refundOrder"; partial: boolean; paid: number }
  | { auto: false; why: string };

export type CaseDetail = CaseRow & {
  customer_reason: string | null;
  messages: CaseMessage[];
  facts: BookingFacts | TicketFacts | null;
  refund: { full: RefundPlan; partial: RefundPlan; role_can_refund: boolean } | null;
  outcome: {
    decision: string | null;
    label: string | null;
    decided_by: string | null;
    decided_at: string | null;
    decided_amount: number | null;
    refund_amount: number | null;
    refund_outcome: "refunded" | "failed" | "manual" | "none" | null;
    refund_detail: string | null;
    note: string | null;
  } | null;
  stripe: {
    dispute_id: string;
    status: string | null;
    bank_reason: string | null;
    evidence_due_by: string | null;
    payment_intent_id: string | null;
    dashboard_url: string;
  } | null;
};

export type DecideBody =
  | { decision: "no_refund"; note: string }
  | { decision: "full_refund"; mode: "refund" | "record"; note?: string }
  | { decision: "partial_refund"; mode: "refund"; refund_percent: number; note?: string }
  | { decision: "partial_refund"; mode: "record"; refund_amount: number; note?: string };

export const aud = (v: number) => `A$${v.toLocaleString("en-AU", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const KEY = ["super-admin", "disputes"] as const;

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

export function useCases(params: { tab: CaseTab; search: string; page: number; perPage: number }) {
  const qs = new URLSearchParams({ tab: params.tab, page: String(params.page), per_page: String(params.perPage) });
  if (params.search) qs.set("search", params.search);
  return useQuery({
    queryKey: [...KEY, "list", params],
    queryFn: () => send<CasePage>(`/api/super-admin/disputes?${qs.toString()}`),
    placeholderData: keepPreviousData,
  });
}

export function useCase(id: string | null) {
  return useQuery({
    queryKey: [...KEY, "case", id],
    queryFn: () => send<{ data: CaseDetail }>(`/api/super-admin/disputes/${id}`).then((r) => r.data),
    enabled: !!id,
  });
}

type Written = { data: CaseDetail; message: string; delivered?: boolean | null };

/** Every write answers with the case as it now stands; lists are re-read. */
function useCaseWrite<B>(id: string, path: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: B) => send<Written>(`/api/super-admin/disputes/${id}/${path}`, { method: "POST", body: JSON.stringify(body) }),
    onSuccess: (res) => {
      qc.setQueryData([...KEY, "case", id], res.data);
      qc.invalidateQueries({ queryKey: [...KEY, "list"] });
    },
    // A refused write often means the case changed: read it again.
    onError: () => qc.invalidateQueries({ queryKey: [...KEY, "case", id] }),
  });
}

export const useSendMessage = (id: string) => useCaseWrite<{ text: string; to: "customer" | "business" | "internal" }>(id, "messages");
export const useSetStatus = (id: string) =>
  useCaseWrite<{ status: "open" } | { status: "waiting"; waiting_on: "customer" | "business" }>(id, "status");
export const useDecide = (id: string) => useCaseWrite<DecideBody>(id, "decide");
