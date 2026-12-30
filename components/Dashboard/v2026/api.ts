"use client";
// Data for the 2026 business dashboard. Everything here calls routes that
// already exist. The /api/mobile/v1/businesses/:id/* routes check the person
// through getAuthUserDetailed, which falls back to the website's session
// cookie when no bearer token is sent, so the website can use them for the
// business the session acts for (session.user.id in a business session).
import { useSession } from "next-auth/react";
import {
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import type { FeeInvoiceDetail } from "@/server/lib/feeInvoices";
import type { SiteView } from "@/server/lib/siteAdmin";
import type { SiteDoc } from "@/lib/site/doc";

export class ApiError extends Error {
  status: number;
  code: string | null;
  constructor(message: string, status: number, code: string | null) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function call<T>(url: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(url, {
    credentials: "same-origin",
    ...init,
    headers: {
      Accept: "application/json",
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...(init.headers ?? {}),
    },
  });
  const json: any = await res.json().catch(() => null);
  if (!res.ok) {
    const err = json?.error;
    const message =
      (typeof err === "string" ? err : err?.message) ??
      json?.message ??
      `Something went wrong (${res.status})`;
    throw new ApiError(message, res.status, typeof err === "object" ? err?.code ?? null : null);
  }
  return json as T;
}

/** Mobile-envelope routes answer { data, error, meta }. */
export const mobile = async <T>(url: string, init?: RequestInit) =>
  (await call<{ data: T }>(url, init)).data;

/** The business this website session acts for, or null for a personal session. */
export function useBizId(): string | null {
  const { data: session } = useSession();
  return session?.user?.category === "business" ? session.user.id : null;
}

export const base = (id: string) => `/api/mobile/v1/businesses/${id}`;

// ---------------------------------------------------------------- types

export type BizBooking = {
  id: string;
  ref: string;
  date: string;
  start_time: string;
  end_time: string;
  time_text: string;
  len_text: string;
  customer: { id: string | null; name: string; phone: string | null; has_account: boolean };
  service: { id: string; name: string };
  team_member: { id: string; name: string } | null;
  price: number;
  currency: string;
  status: string;
  tag: string;
  is_request: boolean;
  source: string;
  note: string | null;
  paid_in_app: boolean;
  payment: {
    status: string;
    paid_in_app: number;
    due_at_venue: number;
    paid_at_register: boolean;
    refunded: number;
    deal: { code: string; discount: number } | null;
  };
  proposal: { start_time: string; time_text: string; date: string; team_member: { name: string } | null; note: string | null } | null;
  cancellation: { by: string; reason: string | null; fee_percent: number } | null;
};

export type BizBookingList = {
  timezone: string;
  days: { date: string; booked: number }[];
  items: BizBooking[];
  requests: BizBooking[];
};

export type BizBookingDetail = {
  booking: BizBooking;
  client: {
    visits: number;
    no_shows: number;
    history: { id: string; date: string; service_name: string; status: string; price: number }[];
  };
};

export type Pause = { kind: "today" | "tomorrow" | "custom" | "indef"; from: string | null; to: string | null };

export type BusinessDetail = {
  id: string;
  name: string;
  slug: string | null;
  image: string | null;
  role: "owner" | "admin" | "staff";
  status: string;
  /** Carried over from an old business account: public while in review. */
  legacy?: boolean;
  booking_model: string;
  city: string | null;
  address: string | null;
  pause: Pause | null;
  rating_avg: number | null;
  review_count: number;
  booking_rules: Record<string, unknown> | null;
  cancellation_policy: Record<string, unknown> | null;
  payouts?: { connected: boolean; payouts_enabled: boolean; schedule: string };
};

export type ReportKpi = { label: string; value: number; text: string; delta_pct: number | null; up: boolean };
export type Report = {
  tab: string;
  range: string;
  tabs: string[];
  kpis: ReportKpi[];
  chart: { title: string; total: string; bars: { label: string; full: string; value: number; text: string }[] } | null;
  lists: { title: string; note: string; rows: { k: string; sub: string; v: string; pct: number }[] }[];
};

export type Earnings = {
  payouts_set_up: boolean;
  payouts_on: boolean;
  fee_percent: number;
  note: string;
  week: { start: string; total: number; days: { date: string; amount: number }[]; bookings_today: number };
  next_payout: { date: string; amount: number };
  pending: number;
  transactions: { title: string; sub: string; amount: number; tone: "in" | "out" | "payout"; at: string }[];
  payouts: { id: string; week: string; amount: number; gross: number; fee: number; status: string; paid_at: string | null }[];
};

export type PayoutAccount = {
  payouts: {
    connected: boolean;
    details_submitted: boolean;
    charges_enabled: boolean;
    payouts_enabled: boolean;
    schedule: string;
    action_required: boolean | null;
    disabled_reason: string | null;
    bank: { bank_name: string | null; last4: string } | null;
  };
};

export type Member = {
  id: string;
  name: string | null;
  email?: string | null;
  image: string | null;
  role: "owner" | "admin" | "staff";
  status: "active" | "invited";
  invite_sent_at: string | null;
  invite_expires_at: string | null;
  expired: boolean;
  joined_at: string | null;
  is_you: boolean;
};

export type BizReview = {
  _id: string;
  business_id: string;
  user?: { _id: string; name?: string; image?: string } | null;
  rating: number;
  comment: string;
  replies: { _id: string; text: string; created_at: string; user?: { name?: string; business_name?: string } | string }[];
  created_at: string;
};

// ---------------------------------------------------------------- queries

const KEY = "biz2026";

export function useBizBookings(from: string, days: number, enabled = true) {
  const id = useBizId();
  return useQuery({
    queryKey: [KEY, "bookings", id, from, days],
    queryFn: () => mobile<BizBookingList>(`${base(id!)}/bookings?from=${from}&days=${days}`),
    enabled: !!id && enabled,
    refetchInterval: 60_000,
  });
}

export function useBizBooking(bookingId: string | null) {
  const id = useBizId();
  return useQuery({
    queryKey: [KEY, "booking", id, bookingId],
    queryFn: () => mobile<BizBookingDetail>(`${base(id!)}/bookings/${bookingId}`),
    enabled: !!id && !!bookingId,
    retry: false,
  });
}

export type BookingAction = "accept" | "decline" | "cancel" | "check-in" | "no-show" | "complete" | "message";

export function useBookingAction() {
  const id = useBizId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ bookingId, action, body }: { bookingId: string; action: BookingAction; body?: Record<string, unknown> }) =>
      mobile<{ booking: BizBooking }>(`${base(id!)}/bookings/${bookingId}/${action}`, {
        method: "POST",
        body: JSON.stringify(body ?? {}),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: [KEY, "bookings"] });
      qc.invalidateQueries({ queryKey: [KEY, "booking"] });
      // Older screens' caches of the same bookings.
      qc.invalidateQueries({ queryKey: ["getbookings"] });
      qc.invalidateQueries({ queryKey: ["business-dashboard"] });
    },
  });
}

export function useBusinessDetail() {
  const id = useBizId();
  return useQuery({
    queryKey: [KEY, "business", id],
    queryFn: () => mobile<{ business: BusinessDetail }>(base(id!)).then((d) => d.business),
    enabled: !!id,
    staleTime: 60_000,
  });
}

// ---------------------------------------------------------------- client notes

export type ClientNote = { id: string; text: string; author_name: string; created_at: string };

/** Private notes this business keeps about a client (owners and admins). */
export function useClientNotes(clientId: string | null) {
  const biz = useBizId();
  return useQuery({
    queryKey: [KEY, "client-notes", biz, clientId],
    queryFn: () => call<{ data: ClientNote[] }>(`/api/clients/${clientId}/notes`).then((d) => d.data),
    enabled: !!biz && !!clientId,
  });
}

export function useAddClientNote(clientId: string) {
  const biz = useBizId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (text: string) =>
      call<{ data: ClientNote }>(`/api/clients/${clientId}/notes`, { method: "POST", body: JSON.stringify({ text }) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: [KEY, "client-notes", biz, clientId] }),
  });
}

export function useDeleteClientNote(clientId: string) {
  const biz = useBizId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (noteId: string) => call<{ success: true }>(`/api/clients/${clientId}/notes/${noteId}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: [KEY, "client-notes", biz, clientId] }),
  });
}

// ---------------------------------------------------------------- phone alerts

/** The signed-in person's push settings (the same ones as in the app). */
export type PushSettings = {
  booking_updates: boolean;
  reminders: boolean;
  messages: boolean;
  saved_updates: boolean;
  weekly_picks: boolean;
  offers: boolean;
};

const PUSH_SETTINGS = "/api/mobile/v1/me/notification-settings";

export function usePushSettings() {
  return useQuery({
    queryKey: [KEY, "push-settings"],
    queryFn: () => mobile<{ settings: PushSettings }>(PUSH_SETTINGS).then((d) => d.settings),
  });
}

export function useSavePushSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (patch: Partial<PushSettings>) =>
      mobile<{ settings: PushSettings }>(PUSH_SETTINGS, { method: "PATCH", body: JSON.stringify(patch) }),
    onSuccess: (d) => qc.setQueryData([KEY, "push-settings"], d.settings),
  });
}

// ---------------------------------------------------------------- setup

export type SetupKey = "basic" | "contact" | "photos" | "payout" | "id";
export type Checklist = {
  items: { key: SetupKey; done: boolean; required: boolean; missing: string[] }[];
  required_done: number;
  required_total: number;
  can_submit: boolean;
};
/** The fields of GET /businesses/:id the setup page reads, beyond BusinessDetail. */
export type SetupBusiness = BusinessDetail & {
  about: string;
  phone: string | null;
  email: string | null;
  abn?: string | null;
  photos: string[];
  categories: string[];
  verification: { submitted_at: string | null; reviewed_at: string | null; rejection_reason: string | null };
};
export type BusinessSetup = { business: SetupBusiness; checklist: Checklist };

/**
 * The business with its go-live checklist (the app's "Business setup"). Always
 * refetched on mount, so it is current after photos are added in Settings.
 */
export function useBusinessSetup() {
  const id = useBizId();
  return useQuery({
    queryKey: [KEY, "setup", id],
    queryFn: () => mobile<BusinessSetup>(base(id!)),
    enabled: !!id,
    staleTime: 0,
  });
}

/** Save profile fields from the setup page; the answer carries the new checklist. */
export function useSaveSetup() {
  const id = useBizId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      mobile<BusinessSetup>(base(id!), { method: "PATCH", body: JSON.stringify(body) }),
    onSuccess: (d) => {
      qc.setQueryData([KEY, "setup", id], d);
      qc.setQueryData([KEY, "business", id], d.business);
    },
  });
}

/** Request verification: the business goes to review. */
export function useRequestVerification() {
  const id = useBizId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => mobile<BusinessSetup>(`${base(id!)}/submit`, { method: "POST" }),
    onSuccess: (d) => {
      qc.setQueryData([KEY, "setup", id], d);
      qc.setQueryData([KEY, "business", id], d.business);
    },
  });
}

/** pause: null resumes; otherwise { kind, from?, to? } as PATCH /businesses/:id takes it. */
export function usePauseBookings() {
  const id = useBizId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (pause: { kind: Pause["kind"]; from?: string; to?: string } | null) =>
      mobile<{ business: BusinessDetail }>(base(id!), { method: "PATCH", body: JSON.stringify({ pause }) }),
    onSuccess: (d) => qc.setQueryData([KEY, "business", id], d.business),
  });
}

/** PATCH /businesses/:id with any fields server/lib/businessInput.ts parsePatch accepts. */
export function usePatchBusiness() {
  const id = useBizId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      mobile<{ business: BusinessDetail }>(base(id!), { method: "PATCH", body: JSON.stringify(body) }),
    onSuccess: (d) => qc.setQueryData([KEY, "business", id], d.business),
  });
}

export function useReport(tab: string, range: string, enabled = true) {
  const id = useBizId();
  return useQuery({
    queryKey: [KEY, "report", id, tab, range],
    queryFn: () => mobile<Report>(`${base(id!)}/reports?tab=${encodeURIComponent(tab)}&range=${range}`),
    enabled: !!id && enabled,
    retry: false,
    staleTime: 60_000,
  });
}

export function useEarnings(enabled = true) {
  const id = useBizId();
  return useQuery({
    queryKey: [KEY, "earnings", id],
    queryFn: () => mobile<Earnings>(`${base(id!)}/earnings`),
    enabled: !!id && enabled,
    retry: false,
    staleTime: 60_000,
  });
}

/** One invoice from WHA for its fees in a month (GET /api/business/fee-invoices). */
export type FeeInvoiceRow = {
  id: string;
  number: string;
  /** YYYY-MM */
  month: string;
  period_from: string;
  period_to: string;
  fee_total: number;
  gst_included: number;
  gst_registered: boolean;
  payouts: number;
  issued_at: string | null;
};

/** The acting business's invoices for WHA fees, newest first. */
export function useFeeInvoices(enabled = true) {
  const id = useBizId();
  return useQuery({
    queryKey: [KEY, "fee-invoices", id],
    queryFn: () => call<{ data: FeeInvoiceRow[] }>("/api/business/fee-invoices").then((r) => r.data),
    enabled: !!id && enabled,
    retry: false,
    staleTime: 60_000,
  });
}

/** One of the acting business's invoices in full, for the printable page. */
export function useFeeInvoice(invoiceId: string) {
  const id = useBizId();
  return useQuery({
    queryKey: [KEY, "fee-invoice", id, invoiceId],
    queryFn: () => call<{ data: Omit<FeeInvoiceDetail, "issued_by_name"> }>(`/api/business/fee-invoices/${invoiceId}`).then((r) => r.data),
    enabled: !!id && !!invoiceId,
    retry: false,
  });
}

export function usePayoutAccount(enabled = true) {
  const id = useBizId();
  return useQuery({
    queryKey: [KEY, "payout-account", id],
    queryFn: () => mobile<PayoutAccount>(`${base(id!)}/payouts`),
    enabled: !!id && enabled,
    retry: false,
    staleTime: 60_000,
  });
}

/** A Stripe link to connect a bank account (owner only); Stripe returns to the Payouts page. */
export function usePayoutSetupLink() {
  const id = useBizId();
  return useMutation({
    mutationFn: () =>
      mobile<{ url: string }>(`${base(id!)}/payouts/onboarding`, { method: "POST", body: JSON.stringify({ return_to: "web" }) }),
  });
}

// ---------------------------------------------------------------- website widget

export type EmbedSettings = { slug: string; bookable: boolean; allowed_domains: string[]; max_domains: number };

/** The booking widget for the business's own website (owners and admins). */
export function useEmbedSettings() {
  const id = useBizId();
  return useQuery({
    queryKey: [KEY, "embed", id],
    queryFn: () => mobile<EmbedSettings>(`${base(id!)}/embed`),
    enabled: !!id,
  });
}

export function useSaveEmbedDomains() {
  const id = useBizId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (allowed_domains: string[]) =>
      mobile<EmbedSettings>(`${base(id!)}/embed`, { method: "PUT", body: JSON.stringify({ allowed_domains }) }),
    onSuccess: (data) => qc.setQueryData([KEY, "embed", id], data),
  });
}

export function useStripeDashboardLink() {
  const id = useBizId();
  return useMutation({
    mutationFn: () => mobile<{ url: string }>(`${base(id!)}/payouts/dashboard`, { method: "POST", body: "{}" }),
  });
}

export function useMembers() {
  const id = useBizId();
  return useQuery({
    queryKey: [KEY, "members", id],
    queryFn: () => mobile<{ members: Member[] }>(`${base(id!)}/members`).then((d) => d.members),
    enabled: !!id,
  });
}

export function useMemberMutations() {
  const id = useBizId();
  const qc = useQueryClient();
  const done = () => qc.invalidateQueries({ queryKey: [KEY, "members"] });
  return {
    invite: useMutation({
      mutationFn: (body: { email: string; role: "admin" | "staff"; name?: string }) =>
        mobile(`${base(id!)}/members`, { method: "POST", body: JSON.stringify(body) }),
      onSuccess: done,
    }),
    resend: useMutation({
      mutationFn: (memberId: string) => mobile(`${base(id!)}/members/${memberId}/resend`, { method: "POST", body: "{}" }),
      onSuccess: done,
    }),
    setRole: useMutation({
      mutationFn: ({ memberId, role }: { memberId: string; role: "admin" | "staff" }) =>
        mobile(`${base(id!)}/members/${memberId}`, { method: "PATCH", body: JSON.stringify({ role }) }),
      onSuccess: done,
    }),
    remove: useMutation({
      mutationFn: (memberId: string) => mobile(`${base(id!)}/members/${memberId}`, { method: "DELETE" }),
      onSuccess: done,
    }),
  };
}

const nameSlug = (s?: string | null) => (s ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");

/**
 * The business's reviews. Reviews are saved under whatever business_id the
 * reviewer's page sent (the business id, or a slug of its name), so this asks
 * for each and merges them, the same keys server/lib/reports.ts counts.
 */
export function useBizReviews() {
  const id = useBizId();
  const { data: session } = useSession();
  const { data: biz } = useBusinessDetail();
  const keys = [...new Set([id, biz?.slug, nameSlug(biz?.name ?? session?.user?.business_name)].filter(Boolean) as string[])];
  return useQuery({
    queryKey: [KEY, "reviews", ...keys],
    queryFn: async () => {
      const lists = await Promise.all(
        keys.map((k) => call<{ data: BizReview[] }>(`/api/review?business_id=${encodeURIComponent(k)}`).then((r) => r.data ?? [])),
      );
      const seen = new Map<string, BizReview>();
      for (const r of lists.flat()) seen.set(r._id, r);
      return [...seen.values()].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
    },
    enabled: !!id && keys.length > 0,
  });
}

export function useReplyToReview() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ reviewId, reply }: { reviewId: string; reply: string }) =>
      call(`/api/review/reply/${reviewId}`, { method: "POST", body: JSON.stringify({ reply }) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: [KEY, "reviews"] }),
  });
}

// ---------------------------------------------------------------- website

export type { SiteView };

export function useSite() {
  const id = useBizId();
  return useQuery({
    queryKey: [KEY, "site", id],
    queryFn: () => mobile<SiteView>(`${base(id!)}/site`),
    enabled: !!id,
  });
}

function useSiteMutation<V>(fn: (id: string, vars: V) => Promise<SiteView>) {
  const id = useBizId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (vars: V) => fn(id!, vars),
    onSuccess: (data) => qc.setQueryData([KEY, "site", id], data),
  });
}

export const useSaveSite = () =>
  useSiteMutation((id, doc: SiteDoc) => mobile<SiteView>(`${base(id)}/site`, { method: "PUT", body: JSON.stringify({ doc }) }));

export const usePublishSite = () =>
  useSiteMutation((id, published: boolean) =>
    mobile<SiteView>(`${base(id)}/site/publish`, { method: "POST", body: JSON.stringify({ published }) }),
  );

export const useConnectDomain = () =>
  useSiteMutation((id, domain: string) => mobile<SiteView>(`${base(id)}/site/domain`, { method: "POST", body: JSON.stringify({ domain }) }));

export const useCheckDomain = () => useSiteMutation<void>((id) => mobile<SiteView>(`${base(id)}/site/domain`));

export const useRemoveDomain = () =>
  useSiteMutation<void>((id) => mobile<SiteView>(`${base(id)}/site/domain`, { method: "DELETE" }));

/** Uploads a file straight to S3 with a signed form; resolves to its public URL. */
export function useSiteUpload() {
  const id = useBizId();
  return async (file: File, kind: "image" | "video"): Promise<string> => {
    if (!id) throw new Error("Sign in as the business to upload.");
    const signed = await mobile<{ url: string; fields: Record<string, string>; public_url: string }>(`${base(id)}/site/upload`, {
      method: "POST",
      body: JSON.stringify({ kind, content_type: file.type, size: file.size }),
    });
    const form = new FormData();
    for (const [k, v] of Object.entries(signed.fields)) form.append(k, v);
    form.append("file", file);
    const res = await fetch(signed.url, { method: "POST", body: form });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new Error(/EntityTooLarge/.test(text) ? "That file is too big." : "The upload didn't finish. Try again.");
    }
    return signed.public_url;
  };
}
