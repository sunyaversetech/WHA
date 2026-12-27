"use client";

// Data hooks for the console. Lists reuse the existing super-admin service
// hooks (same query keys, so caches are shared with older screens); the rest
// call the existing /api/super-admin routes directly. No new endpoints.

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  useSuperAdminGetALLBusiness,
  useSuperAdminGetALLDeal,
  useSuperAdminGetALLEvents,
} from "@/services/super-admin.service";
import type {
  AdminBusiness,
  AdminUser,
  FeedCollection,
  FeedPlacement,
  NotifFeed,
} from "./types";

export const BUSINESSES_KEY = ["getsuperadminbusinesses"];
// Own key: the older users hook shares "getbusinesses" with the public
// business list, so the two could overwrite each other in the cache.
export const USERS_KEY = ["super-admin", "users"];
export const EVENTS_KEY = ["getSuperAdminEvents"];
export const DEALS_KEY = ["getSuperAdminDeals"];
export const NOTIFS_KEY = ["super-admin", "notifications"] as const;
const PLACEMENTS_KEY = ["super-admin", "feed", "placements"];
const COLLECTIONS_KEY = ["super-admin", "feed", "collections"];

/** Reads a JSON response and throws a readable message on failure. */
async function send<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    credentials: "same-origin",
    headers: init?.body ? { "Content-Type": "application/json", Accept: "application/json" } : { Accept: "application/json" },
    cache: "no-store",
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    const msg =
      (json && (json.message || (typeof json.error === "string" ? json.error : json.error?.message))) ||
      `Request failed (${res.status})`;
    throw new Error(msg);
  }
  return json as T;
}

export function useAdminBusinesses() {
  const q = useSuperAdminGetALLBusiness();
  return { ...q, list: (q.data?.data ?? []) as unknown as AdminBusiness[] };
}

export function useAdminUsers() {
  const q = useQuery({
    queryKey: USERS_KEY,
    queryFn: () => send<{ data: AdminUser[] }>("/api/super-admin/users"),
  });
  return { ...q, list: q.data?.data ?? [] };
}

export function useAdminEvents() {
  const q = useSuperAdminGetALLEvents();
  return { ...q, list: q.data?.data ?? [] };
}

export function useAdminDeals() {
  const q = useSuperAdminGetALLDeal();
  return { ...q, list: q.data?.data ?? [] };
}

/** Same query and cache as the notification bell. */
export function useAdminNotifications() {
  return useQuery({
    queryKey: NOTIFS_KEY,
    queryFn: () => send<NotifFeed>("/api/super-admin/notifications"),
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
  });
}

export type ReviewDecision =
  | { id: string; action: "approve" }
  | { id: string; action: "reject"; reason: string }
  | { id: string; verified: boolean };

/** POST /api/super-admin/business/update-verify/[id] — approve, reject (with reason) or toggle verified. */
export function useBusinessDecision() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: ReviewDecision) =>
      send(`/api/super-admin/business/update-verify/${body.id}`, { method: "POST", body: JSON.stringify(body) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: BUSINESSES_KEY }),
  });
}

// ---- What's On feed: featured placements and collections ----

export function usePlacements() {
  return useQuery({
    queryKey: PLACEMENTS_KEY,
    queryFn: () => send<{ data: FeedPlacement[] }>("/api/super-admin/feed/placements"),
  });
}

export function useCollections() {
  return useQuery({
    queryKey: COLLECTIONS_KEY,
    queryFn: () => send<{ data: FeedCollection[] }>("/api/super-admin/feed/collections"),
  });
}

export function usePlacementMutations() {
  const qc = useQueryClient();
  const done = () => qc.invalidateQueries({ queryKey: PLACEMENTS_KEY });
  return {
    create: useMutation({
      mutationFn: (body: Record<string, unknown>) =>
        send("/api/super-admin/feed/placements", { method: "POST", body: JSON.stringify(body) }),
      onSuccess: done,
    }),
    update: useMutation({
      mutationFn: ({ id, ...body }: { id: string } & Record<string, unknown>) =>
        send(`/api/super-admin/feed/placements/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
      onSuccess: done,
    }),
    remove: useMutation({
      mutationFn: (id: string) => send(`/api/super-admin/feed/placements/${id}`, { method: "DELETE" }),
      onSuccess: done,
    }),
  };
}

export function useCollectionMutations() {
  const qc = useQueryClient();
  const done = () => qc.invalidateQueries({ queryKey: COLLECTIONS_KEY });
  return {
    create: useMutation({
      mutationFn: (body: Record<string, unknown>) =>
        send("/api/super-admin/feed/collections", { method: "POST", body: JSON.stringify(body) }),
      onSuccess: done,
    }),
    update: useMutation({
      mutationFn: ({ id, ...body }: { id: string } & Record<string, unknown>) =>
        send(`/api/super-admin/feed/collections/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
      onSuccess: done,
    }),
    remove: useMutation({
      mutationFn: (id: string) => send(`/api/super-admin/feed/collections/${id}`, { method: "DELETE" }),
      onSuccess: done,
    }),
  };
}
