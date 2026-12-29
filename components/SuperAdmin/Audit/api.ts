"use client";

// Data hooks for the Audit log (/api/super-admin/audit).

import { keepPreviousData, useQuery } from "@tanstack/react-query";

export type AuditArea = "accounts" | "money" | "content" | "settings";
export type AuditTab = AuditArea | "all";

export type AuditLine = {
  id: string;
  created_at: string;
  admin: { id: string; name: string | null; email: string | null };
  area: AuditArea;
  action: string;
  target: { type: string | null; id: string | null; label: string | null };
  summary: string;
  details: Record<string, unknown> | null;
};

export type AuditPage = {
  counts: Record<AuditTab, number>;
  areas: AuditArea[];
  data: AuditLine[];
  page: number;
  per_page: number;
  total: number;
  total_pages: number;
};

export type AuditFilters = { area: AuditTab; search: string; from: string; to: string };

/** The export sends at most this many lines (same number as the route). */
export const EXPORT_MAX_ROWS = 5000;

function query(f: AuditFilters): URLSearchParams {
  const qs = new URLSearchParams();
  if (f.area !== "all") qs.set("area", f.area);
  if (f.search) qs.set("search", f.search);
  if (f.from) qs.set("from", f.from);
  if (f.to) qs.set("to", f.to);
  return qs;
}

async function errorOf(res: Response): Promise<Error> {
  const json = await res.json().catch(() => null);
  return new Error((json && typeof json.error === "string" && json.error) || `Request failed (${res.status})`);
}

export function useAuditLog(params: AuditFilters & { page: number; perPage: number }) {
  const qs = query(params);
  qs.set("page", String(params.page));
  qs.set("per_page", String(params.perPage));
  return useQuery({
    queryKey: ["super-admin", "audit", params],
    queryFn: async () => {
      const res = await fetch(`/api/super-admin/audit?${qs.toString()}`, {
        credentials: "same-origin",
        headers: { Accept: "application/json" },
        cache: "no-store",
      });
      if (!res.ok) throw await errorOf(res);
      return (await res.json()) as AuditPage;
    },
    // Keep the last page on screen while the next one loads.
    placeholderData: keepPreviousData,
  });
}

/** Downloads the lines matching the filters as a CSV file built by the server. */
export async function downloadAuditCsv(f: AuditFilters): Promise<{ rows: number; total: number }> {
  const res = await fetch(`/api/super-admin/audit/export?${query(f).toString()}`, { credentials: "same-origin", cache: "no-store" });
  if (!res.ok) throw await errorOf(res);
  const blob = await res.blob();
  const name = /filename="([^"]+)"/.exec(res.headers.get("Content-Disposition") ?? "")?.[1] ?? "wha-audit-log.csv";
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  return { rows: Number(res.headers.get("X-Row-Count")) || 0, total: Number(res.headers.get("X-Total-Count")) || 0 };
}
