"use client";

// Data hooks for Admin team & roles (/api/super-admin/team).

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

export type AdminRole = "super" | "admin";

export type TeamAdmin = {
  id: string;
  name: string | null;
  email: string;
  image: string | null;
  role: AdminRole;
  last_login_at: string | null;
  created_at: string | null;
  is_you: boolean;
};

export type TeamList = { data: TeamAdmin[]; counts: Record<AdminRole, number> };

export type InviteBody = { name: string; email: string; role: AdminRole };
export type InviteResult = { data: TeamAdmin; email_sent: boolean; message: string };

export const ROLE_LABEL: Record<AdminRole, string> = { super: "Super admin", admin: "Admin" };

const TEAM_KEY = ["super-admin", "team"] as const;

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

export function useTeam() {
  return useQuery({ queryKey: [...TEAM_KEY, "list"], queryFn: () => send<TeamList>("/api/super-admin/team") });
}

export function useInviteAdmin() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: InviteBody) => send<InviteResult>("/api/super-admin/team", { method: "POST", body: JSON.stringify(body) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: TEAM_KEY }),
  });
}

export function useChangeRole() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, role }: { id: string; role: AdminRole }) =>
      send<{ data: TeamAdmin; message: string }>(`/api/super-admin/team/${id}`, { method: "PATCH", body: JSON.stringify({ role }) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: TEAM_KEY }),
  });
}

export function useRemoveAdmin() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => send<{ data: { id: string }; message: string }>(`/api/super-admin/team/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: TEAM_KEY }),
  });
}
