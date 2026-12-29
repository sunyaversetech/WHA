"use client";

// Data hooks for the website's support pages.
//   POST /api/support/tickets                              open a ticket (signed in or not)
//   GET  /api/mobile/v1/me/support-tickets                 my tickets
//   GET  /api/mobile/v1/me/support-tickets/:id             one ticket with the conversation
//   POST /api/mobile/v1/me/support-tickets/:id/messages    reply
// All answer with the envelope { data, error: { message, code } | null, meta }.

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

export type TicketStatus = "open" | "waiting" | "solved";
export type TicketCategory = "booking" | "payment" | "account" | "business_listing" | "other";

export type MyTicket = {
  id: string;
  number: string;
  subject: string;
  category: TicketCategory;
  status: TicketStatus;
  created_at: string;
  last_message_at: string;
  last_message_from: "customer" | "admin";
  message_count: number;
};

export type MyTicketMessage = { id: string; from: "customer" | "admin"; author_name: string; text: string; at: string };

export type MyTicketDetail = MyTicket & {
  related: { type: "booking" | "ticket_order" | "business" | "event"; id: string } | null;
  messages: MyTicketMessage[];
};

export type NewTicketBody = {
  subject: string;
  category: TicketCategory;
  message: string;
  name?: string;
  email?: string;
  /** Left empty by people. See ContactForm. */
  website?: string;
};

// Same limits as the routes (server/models/SupportTicket.model.ts).
export const SUBJECT_MAX = 140;
export const TEXT_MAX = 4000;
export const NAME_MAX = 80;
/** A conversation stops taking messages at this many. */
export const MESSAGES_MAX = 200;

export const CATEGORIES: { value: TicketCategory; label: string }[] = [
  { value: "booking", label: "A booking or tickets" },
  { value: "payment", label: "A payment or refund" },
  { value: "account", label: "My account" },
  { value: "business_listing", label: "My business listing" },
  { value: "other", label: "Something else" },
];

/** What a status means to the person who wrote in. */
export const STATUS: Record<TicketStatus, { label: string; cls: string }> = {
  open: { label: "With WHA", cls: "bg-wha-ice text-wha-blue-dark" },
  waiting: { label: "Waiting for your reply", cls: "bg-[#FFF4E0] text-[#8A5200]" },
  solved: { label: "Solved", cls: "bg-[#E7F6EE] text-[#1C7A45]" },
};

export class SupportApiError extends Error {
  status: number;
  code: string | null;
  field: string | null;
  constructor(message: string, status: number, code: string | null = null, field: string | null = null) {
    super(message);
    this.status = status;
    this.code = code;
    this.field = field;
  }
}

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      credentials: "same-origin",
      cache: "no-store",
      ...init,
      headers: { Accept: "application/json", ...(init?.body ? { "Content-Type": "application/json" } : {}) },
    });
  } catch {
    throw new SupportApiError("We couldn’t reach WHA. Check your connection and try again.", 0);
  }
  const json = await res.json().catch(() => null);
  if (!res.ok || !json || json.error) {
    // The site-wide limiter answers 429 with its own shape.
    const message =
      (typeof json?.error?.message === "string" && json.error.message) ||
      (res.status === 429 ? "Too many requests. Please wait a moment and try again." : "Something went wrong. Please try again.");
    const field = typeof json?.meta?.field === "string" ? json.meta.field : null;
    throw new SupportApiError(message, res.status, json?.error?.code ?? null, field);
  }
  return json.data as T;
}

const KEY = ["support", "mine"] as const;

export function useMyTickets(enabled: boolean) {
  return useQuery({
    queryKey: [...KEY, "list"],
    queryFn: () => call<{ tickets: MyTicket[] }>("/api/mobile/v1/me/support-tickets?per_page=50").then((d) => d.tickets),
    enabled,
  });
}

export function useMyTicket(id: string, enabled: boolean) {
  return useQuery({
    queryKey: [...KEY, "ticket", id],
    queryFn: () => call<{ ticket: MyTicketDetail }>(`/api/mobile/v1/me/support-tickets/${id}`).then((d) => d.ticket),
    enabled,
    retry: (count, err) => !(err instanceof SupportApiError && [401, 403, 404].includes(err.status)) && count < 2,
  });
}

export function useOpenTicket() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: NewTicketBody) =>
      call<{ ticket: { id: string | null; number: string } }>("/api/support/tickets", { method: "POST", body: JSON.stringify(body) }).then((d) => d.ticket),
    onSuccess: () => qc.invalidateQueries({ queryKey: KEY }),
  });
}

export function useSendReply(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (text: string) =>
      call<{ ticket: MyTicketDetail }>(`/api/mobile/v1/me/support-tickets/${id}/messages`, { method: "POST", body: JSON.stringify({ text }) }).then((d) => d.ticket),
    onSuccess: (ticket) => {
      qc.setQueryData([...KEY, "ticket", id], ticket);
      qc.invalidateQueries({ queryKey: [...KEY, "list"] });
    },
  });
}

const dateFmt = new Intl.DateTimeFormat("en-AU", { day: "numeric", month: "short", year: "numeric" });
const timeFmt = new Intl.DateTimeFormat("en-AU", { hour: "numeric", minute: "2-digit", hour12: true });
/** In the reader's own time zone. */
export const day = (iso: string) => dateFmt.format(new Date(iso));
export const dayTime = (iso: string) => `${dateFmt.format(new Date(iso))}, ${timeFmt.format(new Date(iso))}`;

// Shared looks, matching the account pages.
export const INPUT =
  "w-full rounded-2xl border-[1.5px] border-wha-line bg-white px-4 text-[15px] text-wha-navy outline-none transition-colors placeholder:text-wha-muted focus:border-wha-blue focus-visible:ring-2 focus-visible:ring-wha-blue/30 read-only:bg-wha-page read-only:text-wha-ink-2 aria-[invalid=true]:border-red-600";
export const BTN_PRIMARY =
  "inline-flex h-[52px] items-center justify-center gap-2.5 rounded-full bg-wha-navy px-[26px] text-[15px] font-bold text-white transition-transform hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:translate-y-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wha-blue focus-visible:ring-offset-2 motion-reduce:transition-none motion-reduce:hover:translate-y-0";
export const BTN_OUTLINE =
  "inline-flex h-11 items-center justify-center rounded-full border-[1.5px] border-wha-navy bg-white px-5 text-sm font-bold text-wha-navy hover:bg-wha-ice-2 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wha-blue focus-visible:ring-offset-2";
export const CARD = "rounded-[26px] border border-wha-line bg-white p-5 sm:p-7";
export const LINK =
  "rounded font-semibold text-wha-blue-dark underline underline-offset-2 hover:text-wha-navy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wha-blue";
