"use client";

// Data hooks for the Ask WHA section (/api/super-admin/ai).

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

export type AskSummary = {
  questions_7d: number;
  questions_30d: number;
  no_results_7d: number;
  looked_wider_7d: number;
  errors_7d: number;
  model_answers_30d: number;
  rules_answers_30d: number;
  input_tokens_30d: number;
  output_tokens_30d: number;
};

export type AskSettings = { enabled: boolean; log_questions: boolean };
export type SafetyRule = { id: string; topic: string; instruction: string };

export type AskOverview = {
  summary: AskSummary;
  /** False today: Ask WHA reads questions with word rules, not an AI model. */
  uses_model: boolean;
  log_keep_days: number;
  settings: AskSettings;
  rules: SafetyRule[];
  max_rules: number;
};

export type UnansweredGroup = {
  key: string;
  question: string;
  asked: number;
  no_results: number;
  looked_wider: number;
  cities: string[];
  last_asked: string;
};

export type UnansweredPage = { data: UnansweredGroup[]; page: number; per_page: number; total: number; total_pages: number };

// Same limits as the routes (server/lib/askLog.ts).
export const RULE_TOPIC_MAX = 60;
export const RULE_INSTRUCTION_MAX = 300;

const AI_KEY = ["super-admin", "ai"] as const;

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

export function useAskOverview() {
  return useQuery({ queryKey: [...AI_KEY, "overview"], queryFn: () => send<AskOverview>("/api/super-admin/ai") });
}

export function useUnanswered(page: number, perPage: number) {
  return useQuery({
    queryKey: [...AI_KEY, "unanswered", page, perPage],
    queryFn: () => send<UnansweredPage>(`/api/super-admin/ai/unanswered?page=${page}&per_page=${perPage}`),
    placeholderData: keepPreviousData,
  });
}

export function useMarkHandled() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (key: string) => send<{ data: { key: string } }>("/api/super-admin/ai/unanswered", { method: "POST", body: JSON.stringify({ key }) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: [...AI_KEY, "unanswered"] }),
  });
}

export function useSaveSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Partial<AskSettings>) => send<{ data: AskSettings }>("/api/super-admin/ai/settings", { method: "PATCH", body: JSON.stringify(body) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: [...AI_KEY, "overview"] }),
  });
}

export function useRuleMutations() {
  const qc = useQueryClient();
  const done = () => qc.invalidateQueries({ queryKey: [...AI_KEY, "overview"] });
  const save = useMutation({
    mutationFn: ({ id, ...body }: { id?: string; topic: string; instruction: string }) =>
      send<{ data: SafetyRule }>(id ? `/api/super-admin/ai/rules/${id}` : "/api/super-admin/ai/rules", {
        method: id ? "PATCH" : "POST",
        body: JSON.stringify(body),
      }),
    onSuccess: done,
  });
  const remove = useMutation({
    mutationFn: (id: string) => send<{ data: { id: string } }>(`/api/super-admin/ai/rules/${id}`, { method: "DELETE" }),
    onSuccess: done,
  });
  return { save, remove };
}
