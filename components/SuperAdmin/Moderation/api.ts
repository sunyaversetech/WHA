"use client";

// Data hooks for Reviews & reports (/api/super-admin/moderation).

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Tone } from "../console/ui";

export type ReportTab = "open" | "done";
export type ReportReason = "spam" | "offensive" | "fake" | "wrong_info" | "other";
export type ReportAction = "keep" | "hide" | "remove" | "unhide" | "done";

export type ReviewContent = {
  kind: "review";
  /** False when the review has been deleted: text and rating are as they were when reported. */
  exists: boolean;
  text: string | null;
  rating: number | null;
  hidden: boolean;
  hidden_reason: string | null;
  written_at: string | null;
};

export type ListingContent = { kind: "business" | "event"; exists: boolean; name: string | null; blocked: boolean };

export type ReportRow = {
  id: string;
  target_type: "review" | "business" | "event";
  target_id: string;
  content: ReviewContent | ListingContent;
  business: { id: string; name: string | null; image: string | null } | null;
  reason: ReportReason;
  note: string | null;
  reporter: { id: string; name: string | null; email: string | null; image: string | null } | null;
  reports_count: number;
  open_reports: number;
  author: {
    id: string;
    name: string | null;
    email: string | null;
    account_exists: boolean;
    blocked: boolean;
    reviews_total: number;
    reviews_hidden: number;
    reviews_removed: number;
  } | null;
  verified_booking: boolean | null;
  status: ReportTab;
  outcome: "kept" | "hidden" | "removed" | null;
  handled_by: string | null;
  handled_at: string | null;
  admin_note: string | null;
  created_at: string;
};

export type ReportPage = {
  counts: Record<ReportTab, number>;
  data: ReportRow[];
  page: number;
  per_page: number;
  total: number;
  total_pages: number;
};

export type ReportDetail = ReportRow & {
  reports: {
    id: string;
    reporter: { id: string; name: string | null; email: string | null } | null;
    reason: ReportReason;
    note: string | null;
    status: ReportTab;
    outcome: "kept" | "hidden" | "removed" | null;
    created_at: string;
  }[];
};

export const REASON_LABEL: Record<ReportReason, string> = {
  spam: "Spam",
  offensive: "Offensive",
  fake: "Fake",
  wrong_info: "Wrong information",
  other: "Other",
};

/** The pill for a report: open, or how it was closed. */
export function statusOf(r: ReportRow): { label: string; tone: Tone } {
  if (r.status === "open") return { label: "Open", tone: "amber" };
  if (r.outcome === "hidden") return { label: "Hidden", tone: "navy" };
  if (r.outcome === "removed") return { label: "Removed", tone: "grey" };
  if (r.outcome === "kept") return { label: "Kept", tone: "green" };
  return { label: "Closed", tone: "grey" };
}

const KEY = ["super-admin", "moderation"] as const;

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

export function useReports(params: { tab: ReportTab; search: string; page: number; perPage: number }) {
  const qs = new URLSearchParams({ tab: params.tab, page: String(params.page), per_page: String(params.perPage) });
  if (params.search) qs.set("search", params.search);
  return useQuery({
    queryKey: [...KEY, "list", params],
    queryFn: () => send<ReportPage>(`/api/super-admin/moderation?${qs.toString()}`),
    placeholderData: keepPreviousData,
  });
}

export function useReport(id: string | null) {
  return useQuery({
    queryKey: [...KEY, "report", id],
    queryFn: () => send<{ data: ReportDetail }>(`/api/super-admin/moderation/${id}`).then((r) => r.data),
    enabled: !!id,
  });
}

export type ActionResult = { data: { action: ReportAction; reports_closed: number; author_told?: boolean }; message: string };

export function useReportAction(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { action: ReportAction; reason?: string }) =>
      send<ActionResult>(`/api/super-admin/moderation/${id}/action`, { method: "POST", body: JSON.stringify(body) }),
    // Success or not, the report may have changed: read everything again.
    onSettled: () => qc.invalidateQueries({ queryKey: KEY }),
  });
}
