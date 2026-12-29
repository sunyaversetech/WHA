"use client";

// Data hooks for Platform settings (/api/super-admin/settings).

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { LegalHistoryEntry, SettingValues } from "@/lib/platform-settings";

export type SettingsData = { values: SettingValues; legal_history: LegalHistoryEntry[] };
export type SaveResult = { data: SettingsData & { changed: string[] }; message: string };

const KEY = ["super-admin", "settings"] as const;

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

export function useSettings() {
  return useQuery({
    queryKey: KEY,
    queryFn: () => send<{ data: SettingsData }>("/api/super-admin/settings").then((r) => r.data),
  });
}

export function useSaveSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (values: Partial<SettingValues>) =>
      send<SaveResult>("/api/super-admin/settings", { method: "PATCH", body: JSON.stringify({ values }) }),
    onSuccess: (res) => {
      qc.setQueryData(KEY, { values: res.data.values, legal_history: res.data.legal_history } satisfies SettingsData);
      // Fees & plans shows whether the company details are filled in.
      qc.invalidateQueries({ queryKey: ["super-admin", "fees"] });
    },
  });
}
