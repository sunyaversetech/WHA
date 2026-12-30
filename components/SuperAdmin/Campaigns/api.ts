"use client";

// Data hooks for Notifications & campaigns (/api/super-admin/campaigns).

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

export type Channel = "inbox_push" | "email";
export type Audience = "customers" | "business_owners";
export type CampaignStatus = "draft" | "scheduled" | "sending" | "sent" | "cancelled" | "failed";

export type Campaign = {
  id: string;
  title: string;
  message_title: string;
  message_body: string;
  link: string | null;
  channels: Channel[];
  audience: Audience;
  city: string | null;
  status: CampaignStatus;
  scheduled_at: string | null;
  started_at: string | null;
  sent_at: string | null;
  counts: { targeted: number; inbox_sent: number; push_sent: number; emails_sent: number; skipped: number };
  error: string | null;
  created_by: string | null;
  created_at: string | null;
  updated_at: string | null;
};

export type CampaignBody = {
  title: string;
  message_title: string;
  message_body: string;
  link: string | null;
  channels: Channel[];
  audience: Audience;
  city: string | null;
};

export type CampaignsPage = {
  summary: { push_offers: number; email_opt_in: number; unsubscribed: number };
  counts: Record<CampaignStatus | "all", number>;
  max_recipients: number;
  data: Campaign[];
  page: number;
  per_page: number;
  total: number;
  total_pages: number;
};

export type Reach = { people: number; inbox: number | null; push: number | null; email: number | null; limit: number; over_limit: number };
export type TestResult = { inbox: boolean | null; push_devices: number | null; email: boolean | null; email_problem: string | null };
export type SendResult = { data: Campaign; result: "scheduled" | "sent" | "more" | "failed" | "busy" };

// Same limits as the model (server/models/Campaign.model.ts).
export const LIMITS = { title: 80, message_title: 65, message_body: 180, link: 200, city: 60 } as const;

const KEY = ["super-admin", "campaigns"] as const;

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

const post = <T,>(url: string, body?: unknown) => send<T>(url, { method: "POST", body: JSON.stringify(body ?? {}) });

export function useCampaigns(params: { status: CampaignStatus | ""; page: number; perPage: number }) {
  const qs = new URLSearchParams({ page: String(params.page), per_page: String(params.perPage) });
  if (params.status) qs.set("status", params.status);
  return useQuery({
    queryKey: [...KEY, "list", params],
    queryFn: () => send<CampaignsPage>(`/api/super-admin/campaigns?${qs.toString()}`),
    placeholderData: keepPreviousData,
    // A send in progress moves on in the background: keep the counts fresh.
    refetchInterval: (q) => (q.state.data?.data.some((c) => c.status === "sending") ? 15_000 : false),
  });
}

/** How many people the audience reaches right now (counts only). */
export function useReach(body: Pick<CampaignBody, "channels" | "audience" | "city">, enabled: boolean) {
  return useQuery({
    queryKey: [...KEY, "reach", [...body.channels].sort().join("+"), body.audience, body.city ?? ""],
    queryFn: () => post<{ data: Reach }>("/api/super-admin/campaigns/preview", body).then((r) => r.data),
    enabled: enabled && body.channels.length > 0,
    staleTime: 30_000,
  });
}

export function useCampaignMutations() {
  const qc = useQueryClient();
  const done = () => qc.invalidateQueries({ queryKey: KEY });
  const save = useMutation({
    mutationFn: ({ id, body }: { id?: string; body: CampaignBody }) =>
      send<{ data: Campaign }>(id ? `/api/super-admin/campaigns/${id}` : "/api/super-admin/campaigns", {
        method: id ? "PATCH" : "POST",
        body: JSON.stringify(body),
      }).then((r) => r.data),
    onSuccess: done,
  });
  const remove = useMutation({
    mutationFn: (id: string) => send<{ data: { id: string } }>(`/api/super-admin/campaigns/${id}`, { method: "DELETE" }),
    onSuccess: done,
  });
  const test = useMutation({
    mutationFn: (id: string) => post<{ data: TestResult }>(`/api/super-admin/campaigns/${id}/test`).then((r) => r.data),
  });
  const sendNow = useMutation({
    mutationFn: ({ id, scheduled_at }: { id: string; scheduled_at: string | null }) =>
      post<SendResult>(`/api/super-admin/campaigns/${id}/send`, { scheduled_at }),
    // Refresh either way: a send that timed out here may still have started.
    onSettled: done,
  });
  const cancel = useMutation({
    mutationFn: (id: string) => post<{ data: Campaign }>(`/api/super-admin/campaigns/${id}/cancel`).then((r) => r.data),
    onSuccess: done,
  });
  return { save, remove, test, sendNow, cancel };
}
