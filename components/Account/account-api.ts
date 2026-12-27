"use client";

// Data hooks for the personal account pages. Everything here calls routes
// that already exist and accept the website's session cookie:
//   /api/bookings/user               bookings (list, cancel, reschedule)
//   /api/tickets                     event tickets and deal vouchers
//   /api/mobile/v1/me                profile (first/last name, phone)
//   /api/mobile/v1/me/points         reward points balance and history
//   /api/mobile/v1/me/payment-methods saved cards (Stripe)
// The /api/mobile/v1/* routes fall back to the NextAuth session when no
// bearer token is sent (server/lib/getAuthUser.ts), and answer with the
// envelope { data, error: { message, code } | null, meta }.

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSession } from "next-auth/react";

export class AccountApiError extends Error {
  status: number;
  code: string | null;
  constructor(message: string, status: number, code: string | null = null) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

/** Calls a /api/mobile/v1 route and unwraps its envelope. */
async function mobileFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: "same-origin",
    ...init,
    headers: {
      Accept: "application/json",
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...init?.headers,
    },
  });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json || json.error) {
    throw new AccountApiError(
      json?.error?.message ?? "Something went wrong. Please try again.",
      res.status,
      json?.error?.code ?? null,
    );
  }
  return json.data as T;
}

// ─── Profile ────────────────────────────────────────────────────────────────

export type AccountMe = {
  id: string;
  email: string;
  name?: string;
  first_name?: string;
  last_name?: string;
  phone_number?: string;
  location?: string;
  image?: string;
  category: "user" | "business" | "super-admin";
};

export const accountKeys = {
  me: ["account", "me"] as const,
  points: ["account", "points"] as const,
  cards: ["account", "payment-methods"] as const,
  bookings: ["account", "bookings"] as const,
};

export function useAccountMe() {
  const { status } = useSession();
  return useQuery({
    queryKey: accountKeys.me,
    queryFn: async () =>
      (await mobileFetch<{ user: AccountMe }>("/api/mobile/v1/me")).user,
    enabled: status === "authenticated",
    staleTime: 60_000,
  });
}

export function useUpdateAccountMe() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: {
      first_name?: string;
      last_name?: string;
      phone_number?: string;
    }) =>
      mobileFetch<{ user: AccountMe }>("/api/mobile/v1/me", {
        method: "PATCH",
        body: JSON.stringify(body),
      }),
    onSuccess: (data) => {
      queryClient.setQueryData(accountKeys.me, data.user);
    },
  });
}

// ─── Reward points ──────────────────────────────────────────────────────────

export type PointsEntry = {
  id: string;
  kind: "earned" | "pending" | "used";
  pts: number;
  title: string;
  sub: string | null;
  date: string;
  lands_at: string | null;
};

export type PointsData = {
  balance: number;
  pending: number;
  balance_value: number;
  history: PointsEntry[];
};

export function useAccountPoints() {
  const { status } = useSession();
  return useQuery({
    queryKey: accountKeys.points,
    queryFn: () => mobileFetch<PointsData>("/api/mobile/v1/me/points"),
    enabled: status === "authenticated",
    staleTime: 60_000,
  });
}

// ─── Saved cards ────────────────────────────────────────────────────────────

export type SavedCard = {
  id: string;
  brand: string;
  last4: string;
  exp_month: number;
  exp_year: number;
  default: boolean;
  wallet: string | null;
};

export function usePaymentMethods() {
  const { status } = useSession();
  return useQuery({
    queryKey: accountKeys.cards,
    queryFn: async () =>
      (await mobileFetch<{ cards: SavedCard[] }>("/api/mobile/v1/me/payment-methods"))
        .cards,
    enabled: status === "authenticated",
    // A 4xx or "payments not set up" answer won't change on a retry.
    retry: (count, error) =>
      !(
        error instanceof AccountApiError &&
        (error.status < 500 || error.code === "PAYMENTS_UNAVAILABLE")
      ) && count < 2,
  });
}

export function useRemoveCard() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (pmId: string) =>
      mobileFetch<{ cards: SavedCard[] }>(
        `/api/mobile/v1/me/payment-methods/${encodeURIComponent(pmId)}`,
        { method: "DELETE" },
      ),
    onSuccess: (data) => queryClient.setQueryData(accountKeys.cards, data.cards),
  });
}

export function useMakeDefaultCard() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (pmId: string) =>
      mobileFetch<{ cards: SavedCard[] }>(
        `/api/mobile/v1/me/payment-methods/${encodeURIComponent(pmId)}/default`,
        { method: "POST" },
      ),
    onSuccess: (data) => queryClient.setQueryData(accountKeys.cards, data.cards),
  });
}

export type CardSetup = {
  setup_intent_client_secret: string;
  publishable_key: string | null;
};

export function createCardSetup() {
  return mobileFetch<CardSetup>("/api/mobile/v1/me/payment-methods/setup", {
    method: "POST",
  });
}
