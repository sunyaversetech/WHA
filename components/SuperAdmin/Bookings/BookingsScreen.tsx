"use client";

// Bookings & orders (design: "bookings"). Every service booking, ticket order
// and deal redemption from GET /api/super-admin/bookings. Read-only: refunds,
// resending a confirmation and flagging are not built, so there are no buttons
// for them.

import { useEffect, useState } from "react";
import Link from "next/link";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ExternalLink } from "lucide-react";
import { num } from "../console/format";
import {
  Btn,
  EmptyState,
  ErrorState,
  FilterTabs,
  PageHeader,
  Pill,
  SearchField,
  Table,
  TableCard,
  Td,
  Th,
  THead,
  Tr,
  focusRing,
  type Tone,
} from "../console/ui";
import { cn } from "@/lib/utils";
import type { AdminOrder, AdminOrdersResponse, OrderFilter, OrderType } from "./types";

const PER_PAGE = 25;

const TABS: { key: OrderFilter; label: string }[] = [
  { key: "all", label: "All" },
  { key: "services", label: "Services" },
  { key: "tickets", label: "Tickets" },
  { key: "deals", label: "Deals" },
];

const TYPE_LABEL: Record<OrderType, string> = { service: "Service", ticket: "Tickets", deal: "Deal" };

// Each source has its own statuses; the labels say what they mean for it.
const STATUS: Record<OrderType, Record<string, { label: string; tone: Tone }>> = {
  service: {
    pending: { label: "Pending", tone: "amber" },
    confirmed: { label: "Confirmed", tone: "blue" },
    rescheduled: { label: "Rescheduled", tone: "blue" },
    arrived: { label: "Checked in", tone: "blue" },
    completed: { label: "Completed", tone: "green" },
    cancelled: { label: "Cancelled", tone: "grey" },
    no_show: { label: "No-show", tone: "amber" },
    refunded: { label: "Refunded", tone: "grey" },
  },
  ticket: {
    pending: { label: "Not scanned", tone: "blue" },
    verified: { label: "Checked in", tone: "green" },
    refunded: { label: "Refunded", tone: "grey" },
  },
  deal: {
    pending: { label: "Claimed", tone: "blue" },
    verified: { label: "Redeemed", tone: "green" },
  },
};

const PAYMENT: Record<string, string> = {
  unpaid: "Not paid online",
  pending: "Payment pending",
  authorized: "Card hold",
  paid: "Paid",
  partially_refunded: "Part refunded",
  refunded: "Refunded",
  failed: "Payment failed",
};

const EMPTY: Record<OrderFilter, string> = {
  all: "No bookings or orders yet.",
  services: "No service bookings yet.",
  tickets: "No ticket orders yet.",
  deals: "No deal redemptions yet.",
};

const aud = (v: number) => `A$${v.toLocaleString("en-AU", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

// The console shows every time in Sydney time, wherever the admin is.
const dayFmt = new Intl.DateTimeFormat("en-AU", { timeZone: "Australia/Sydney", day: "numeric", month: "short", year: "numeric" });
const timeFmt = new Intl.DateTimeFormat("en-AU", { timeZone: "Australia/Sydney", hour: "numeric", minute: "2-digit", hour12: true });
const day = (iso: string) => dayFmt.format(new Date(iso));
const dayTime = (iso: string) => `${day(iso)}, ${timeFmt.format(new Date(iso))}`;

function useDebounced(value: string, ms = 300) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

async function fetchOrders(type: OrderFilter, search: string, page: number): Promise<AdminOrdersResponse> {
  const qs = new URLSearchParams({ type, page: String(page), per_page: String(PER_PAGE) });
  if (search) qs.set("search", search);
  const res = await fetch(`/api/super-admin/bookings?${qs}`, {
    credentials: "same-origin",
    headers: { Accept: "application/json" },
    cache: "no-store",
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new Error((json && typeof json.error === "string" && json.error) || `Request failed (${res.status})`);
  return json as AdminOrdersResponse;
}

function TwoLine({ main, sub, strong }: { main: React.ReactNode; sub?: React.ReactNode; strong?: boolean }) {
  return (
    <span className="flex min-w-0 flex-col">
      <span className={cn("max-w-[240px] truncate", strong && "font-semibold text-wha-navy")}>{main}</span>
      {sub ? <span className="max-w-[240px] truncate text-xs text-wha-muted">{sub}</span> : null}
    </span>
  );
}

function AmountCell({ o }: { o: AdminOrder }) {
  const { total, paid, refunded } = o.amount;
  const back = refunded > 0 ? `${aud(refunded)} refunded` : null;
  if (o.type === "deal") {
    // The claim doesn't store what was paid, so no figure is shown.
    return paid === 0 ? <TwoLine main="—" sub="No online payment" /> : <TwoLine main="Paid online" sub="Amount not recorded" />;
  }
  if (o.type === "ticket") {
    return <TwoLine strong main={aud(total ?? 0)} sub={back ?? `${o.quantity} ticket${o.quantity === 1 ? "" : "s"}`} />;
  }
  const state = PAYMENT[o.payment_status ?? ""] ?? o.payment_status;
  const inApp = paid ? `${aud(paid)} in the app` : null;
  return <TwoLine strong main={aud(total ?? 0)} sub={back ?? [state, inApp].filter(Boolean).join(" · ")} />;
}

function SkeletonRows() {
  return (
    <>
      {Array.from({ length: 8 }, (_, r) => (
        <tr key={r} className="border-t border-[#EDF0F6]">
          {Array.from({ length: 7 }, (_, c) => (
            <td key={c} className={cn("py-3", c === 0 ? "pl-5 pr-2" : c === 6 ? "pl-2 pr-5" : "px-2")}>
              <div className="h-9 animate-pulse rounded-lg bg-[#EDF2FA]" />
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}

export default function BookingsScreen() {
  const [tab, setTab] = useState<OrderFilter>("all");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const search = useDebounced(q.trim());

  const { data, isPending, isError, isPlaceholderData, isFetching, refetch } = useQuery({
    queryKey: ["super-admin", "bookings", tab, search, page],
    queryFn: () => fetchOrders(tab, search, page),
    // Keep the rows on screen while the next page or tab loads.
    placeholderData: keepPreviousData,
  });

  const rows = data?.data ?? [];
  const pages = data?.total_pages ?? 1;

  return (
    <>
      <PageHeader title="Bookings & orders" sub="Every booking, ticket order and deal redemption" />

      <div className="flex flex-wrap items-center gap-3">
        <FilterTabs
          label="Type"
          tabs={TABS.map((t) => ({ ...t, count: data?.counts[t.key] }))}
          value={tab}
          onChange={(k) => {
            setTab(k);
            setPage(1);
          }}
        />
        <span className="flex-1" />
        <SearchField
          value={q}
          onChange={(v) => {
            setQ(v);
            setPage(1);
          }}
          label="Search ID, customer or business"
        />
      </div>

      <TableCard label="Bookings and orders">
        {isError ? (
          <ErrorState onRetry={() => refetch()} what="bookings and orders" />
        ) : (
          <>
            <div role={isPending ? "status" : undefined} aria-label={isPending ? "Loading bookings and orders" : undefined}>
              <Table>
                <THead>
                  <Th first>Booking</Th>
                  <Th>Customer</Th>
                  <Th>Business</Th>
                  <Th>Type</Th>
                  <Th>When</Th>
                  <Th>Amount</Th>
                  <Th>Status</Th>
                </THead>
                <tbody className={cn(isPlaceholderData && "opacity-50 transition-opacity")} aria-busy={isFetching}>
                  {isPending ? (
                    <SkeletonRows />
                  ) : (
                    rows.map((o) => {
                      const st = STATUS[o.type][o.status] ?? { label: o.status, tone: "grey" as Tone };
                      return (
                        <Tr key={`${o.type}-${o.id}`}>
                          <Td first>
                            <TwoLine strong main={o.reference} sub={o.title ?? "No longer listed"} />
                          </Td>
                          <Td>
                            {o.customer ? (
                              <TwoLine main={o.customer.name || o.customer.email || "No name"} sub={o.customer.name ? o.customer.email : null} />
                            ) : (
                              <span className="text-wha-muted">Account removed</span>
                            )}
                          </Td>
                          <Td>
                            {o.business ? (
                              <span className="flex items-center gap-1.5">
                                <Link
                                  href={`/super-admin/businesses?highlight=${o.business.id}`}
                                  className={cn("max-w-[220px] truncate rounded font-semibold text-wha-navy hover:underline", focusRing)}>
                                  {o.business.name}
                                </Link>
                                <a
                                  href={`/businesses/${o.business.slug || o.business.id}`}
                                  target="_blank"
                                  rel="noreferrer"
                                  aria-label={`Open ${o.business.name}’s public page in a new tab`}
                                  className={cn("rounded text-wha-muted hover:text-wha-navy", focusRing)}>
                                  <ExternalLink aria-hidden="true" size={14} />
                                </a>
                              </span>
                            ) : (
                              <span className="text-wha-muted">Business removed</span>
                            )}
                          </Td>
                          <Td>{TYPE_LABEL[o.type]}</Td>
                          <Td>
                            <TwoLine
                              main={o.when_kind === "created" ? dayTime(o.created_at) : dayTime(o.when)}
                              sub={
                                o.when_kind === "appointment"
                                  ? `Appointment · booked ${day(o.created_at)}`
                                  : o.when_kind === "event"
                                    ? `Event starts · bought ${day(o.created_at)}`
                                    : o.type === "deal"
                                      ? "Claimed"
                                      : "Bought"
                              }
                            />
                          </Td>
                          <Td>
                            <AmountCell o={o} />
                          </Td>
                          <Td last>
                            <Pill tone={st.tone}>{st.label}</Pill>
                          </Td>
                        </Tr>
                      );
                    })
                  )}
                </tbody>
              </Table>
            </div>
            {!isPending && rows.length === 0 ? (
              <EmptyState>{search ? "No bookings or orders match your search." : EMPTY[tab]}</EmptyState>
            ) : null}
            {data && data.total > 0 ? (
              <div className="flex flex-wrap items-center gap-3 border-t border-[#EDF0F6] px-5 py-3 text-[13px] text-wha-muted">
                <span className="flex-1">
                  Page {num(data.page)} of {num(pages)} · {num(data.total)} in total · times are Sydney time
                </span>
                <Btn size="sm" disabled={page <= 1 || isFetching} onClick={() => setPage((p) => Math.max(1, p - 1))}>
                  Previous
                </Btn>
                <Btn size="sm" disabled={page >= pages || isFetching} onClick={() => setPage((p) => p + 1)}>
                  Next
                </Btn>
              </div>
            ) : null}
          </>
        )}
      </TableCard>
    </>
  );
}
