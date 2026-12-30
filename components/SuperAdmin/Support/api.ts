"use client";

// Data hooks for Support tickets (/api/super-admin/support).

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

export type TicketStatus = "open" | "waiting" | "solved";
export type TicketPriority = "low" | "normal" | "high";
export type RelatedType = "booking" | "ticket_order" | "business" | "event";

export type TicketRow = {
  id: string;
  number: string;
  subject: string;
  category: string;
  priority: TicketPriority;
  status: TicketStatus;
  who: "customer" | "business";
  from: {
    name: string;
    email: string;
    user_id: string | null;
    business: { id: string; name: string | null } | null;
  };
  assigned_to: { id: string; name: string | null } | null;
  created_at: string;
  last_message_at: string;
  last_message_from: "customer" | "admin";
  message_count: number;
  first_reply_at: string | null;
  solved_at: string | null;
};

export type TicketMessage = { id: string; from: "customer" | "admin"; author_name: string; text: string; at: string };

export type TicketDetail = TicketRow & {
  related: { type: RelatedType; id: string; label: string | null } | null;
  messages: TicketMessage[];
};

export type TicketsPage = {
  tiles: { open: number; solved_30d: number; first_reply_median_minutes: number | null; first_reply_sample: number };
  counts: Record<TicketStatus, number>;
  data: TicketRow[];
  page: number;
  per_page: number;
  total: number;
  total_pages: number;
};

export type SupportAdmin = { id: string; name: string; email: string | null; is_me: boolean };

export type TicketChange = { assigned_to?: string | null; priority?: TicketPriority; status?: TicketStatus };
export type ReplyResult = { data: TicketDetail; email_sent: boolean; notified: boolean };

// Same limit as the route.
export const TEXT_MAX = 4000;

const KEY = ["super-admin", "support"] as const;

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

export function useTickets(params: { tab: TicketStatus; search: string; mine: boolean; page: number; perPage: number }) {
  const qs = new URLSearchParams({ tab: params.tab, page: String(params.page), per_page: String(params.perPage) });
  if (params.search) qs.set("search", params.search);
  if (params.mine) qs.set("mine", "1");
  return useQuery({
    queryKey: [...KEY, "list", params],
    queryFn: () => send<TicketsPage>(`/api/super-admin/support?${qs.toString()}`),
    // Keep the last page on screen while the next one loads.
    placeholderData: keepPreviousData,
  });
}

export function useTicket(id: string | null) {
  return useQuery({
    queryKey: [...KEY, "ticket", id],
    queryFn: () => send<{ data: TicketDetail }>(`/api/super-admin/support/${id}`).then((r) => r.data),
    enabled: !!id,
  });
}

export function useSupportAdmins(enabled: boolean) {
  return useQuery({
    queryKey: [...KEY, "admins"],
    queryFn: () => send<{ data: SupportAdmin[] }>("/api/super-admin/support/admins").then((r) => r.data),
    enabled,
    staleTime: 5 * 60 * 1000,
  });
}

export function useUpdateTicket(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (change: TicketChange) =>
      send<{ data: TicketDetail; message: string }>(`/api/super-admin/support/${id}`, { method: "PATCH", body: JSON.stringify(change) }),
    onSuccess: (res) => {
      qc.setQueryData([...KEY, "ticket", id], res.data);
      qc.invalidateQueries({ queryKey: [...KEY, "list"] });
    },
  });
}

export function useReplyToTicket(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (text: string) => send<ReplyResult>(`/api/super-admin/support/${id}/reply`, { method: "POST", body: JSON.stringify({ text }) }),
    onSuccess: (res) => {
      qc.setQueryData([...KEY, "ticket", id], res.data);
      qc.invalidateQueries({ queryKey: [...KEY, "list"] });
    },
  });
}
