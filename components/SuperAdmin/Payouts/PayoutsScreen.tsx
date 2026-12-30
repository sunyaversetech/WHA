"use client";

// Payouts (design: "payouts"). The weekly payouts made to businesses, from
// GET /api/super-admin/payouts. Read-only: hold, release and retry are not
// built, so there are no buttons for them. The design's "Upcoming" and "Held"
// tabs are left out: a payout only exists once the Monday run creates it, and
// nothing can be held yet.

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
  KpiTile,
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
import type { AdminPayout, AdminPayoutsResponse, PayoutFilter, PayoutStatus } from "./types";

const PER_PAGE = 25;

const TABS: { key: PayoutFilter; label: string }[] = [
  { key: "all", label: "All" },
  { key: "pending", label: "Processing" },
  { key: "failed", label: "Failed" },
  { key: "paid", label: "Paid" },
];

const STATUS: Record<PayoutStatus, { label: string; tone: Tone }> = {
  pending: { label: "Processing", tone: "blue" },
  paid: { label: "Paid", tone: "green" },
  failed: { label: "Failed", tone: "amber" },
};

const EMPTY: Record<PayoutFilter, string> = {
  all: "No payouts yet. They appear here after the Monday payout run.",
  pending: "No payouts are processing.",
  failed: "No failed payouts.",
  paid: "No paid payouts yet.",
};

const aud = (v: number) => `A$${v.toLocaleString("en-AU", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const plural = (n: number, one: string) => `${num(n)} ${one}${n === 1 ? "" : "s"}`;

// The console shows every time in Sydney time, wherever the admin is.
const dayFmt = new Intl.DateTimeFormat("en-AU", { timeZone: "Australia/Sydney", day: "numeric", month: "short", year: "numeric" });
const timeFmt = new Intl.DateTimeFormat("en-AU", { timeZone: "Australia/Sydney", hour: "numeric", minute: "2-digit", hour12: true });
const dayTime = (iso: string) => `${dayFmt.format(new Date(iso))}, ${timeFmt.format(new Date(iso))}`;
// `week` is already a Sydney calendar date (YYYY-MM-DD), so it is formatted as is.
const weekFmt = new Intl.DateTimeFormat("en-AU", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" });
const weekDay = (week: string) => {
  const d = new Date(`${week}T00:00:00Z`);
  return isNaN(d.getTime()) ? week : weekFmt.format(d);
};

function useDebounced(value: string, ms = 300) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

async function fetchPayouts(status: PayoutFilter, search: string, page: number): Promise<AdminPayoutsResponse> {
  const qs = new URLSearchParams({ status, page: String(page), per_page: String(PER_PAGE) });
  if (search) qs.set("search", search);
  const res = await fetch(`/api/super-admin/payouts?${qs}`, {
    credentials: "same-origin",
    headers: { Accept: "application/json" },
    cache: "no-store",
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new Error((json && typeof json.error === "string" && json.error) || `Request failed (${res.status})`);
  return json as AdminPayoutsResponse;
}

function covers(p: AdminPayout): string {
  const parts = [
    p.items.bookings ? plural(p.items.bookings, "booking") : null,
    p.items.tickets ? plural(p.items.tickets, "ticket order") : null,
  ].filter(Boolean);
  return parts.length ? parts.join(" · ") : "—";
}

const COLS = 8;

function SkeletonRows() {
  return (
    <>
      {Array.from({ length: 8 }, (_, r) => (
        <tr key={r} className="border-t border-[#EDF0F6]">
          {Array.from({ length: COLS }, (_, c) => (
            <td key={c} className={cn("py-3", c === 0 ? "pl-5 pr-2" : c === COLS - 1 ? "pl-2 pr-5" : "px-2")}>
              <div className="h-9 animate-pulse rounded-lg bg-[#EDF2FA]" />
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}

export default function PayoutsScreen() {
  const [tab, setTab] = useState<PayoutFilter>("all");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const search = useDebounced(q.trim());

  const { data, isPending, isError, isPlaceholderData, isFetching, refetch } = useQuery({
    queryKey: ["super-admin", "payouts", tab, search, page],
    queryFn: () => fetchPayouts(tab, search, page),
    // Keep the rows on screen while the next page or tab loads.
    placeholderData: keepPreviousData,
  });

  const rows = data?.data ?? [];
  const pages = data?.total_pages ?? 1;
  const t = data?.totals;

  return (
    <>
      <PageHeader title="Payouts" sub="Money we send to businesses every Monday" />

      {t ? (
        <div className="grid grid-cols-2 gap-3.5 xl:grid-cols-4">
          <KpiTile label="Paid to businesses" value={aud(t.paid.amount)} sub={plural(t.paid.count, "payout")} />
          <KpiTile label="Processing" value={aud(t.pending.amount)} sub={plural(t.pending.count, "payout")} />
          <KpiTile
            label="Failed"
            value={aud(t.failed.amount)}
            sub={plural(t.failed.count, "payout")}
            subTone={t.failed.count ? "amber" : "muted"}
          />
          <KpiTile label="WHA fees on paid payouts" value={aud(t.paid.fee)} sub={`From ${aud(t.paid.gross)} in sales`} />
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        <FilterTabs
          label="Payout status"
          tabs={TABS.map((x) => ({ ...x, count: data?.counts[x.key] }))}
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
          label="Search business name"
        />
      </div>

      <TableCard label="Payouts">
        {isError ? (
          <ErrorState onRetry={() => refetch()} what="payouts" />
        ) : (
          <>
            <div role={isPending ? "status" : undefined} aria-label={isPending ? "Loading payouts" : undefined}>
              <Table>
                <THead>
                  <Th first>Business</Th>
                  <Th>Week of</Th>
                  <Th>Covers</Th>
                  <Th right>Sales</Th>
                  <Th right>WHA fee</Th>
                  <Th right>Payout</Th>
                  <Th>Stripe transfer</Th>
                  <Th>Status</Th>
                </THead>
                <tbody className={cn(isPlaceholderData && "opacity-50 transition-opacity")} aria-busy={isFetching}>
                  {isPending ? (
                    <SkeletonRows />
                  ) : (
                    rows.map((p) => {
                      const st = STATUS[p.status] ?? { label: p.status, tone: "grey" as Tone };
                      return (
                        <Tr key={p.id}>
                          <Td first>
                            {p.business ? (
                              <span className="flex items-center gap-1.5">
                                <Link
                                  href={`/super-admin/businesses?highlight=${p.business.id}`}
                                  className={cn("max-w-[240px] truncate rounded font-semibold text-wha-navy hover:underline", focusRing)}>
                                  {p.business.name}
                                </Link>
                                <a
                                  href={`/businesses/${p.business.slug || p.business.id}`}
                                  target="_blank"
                                  rel="noreferrer"
                                  aria-label={`Open ${p.business.name}’s public page in a new tab`}
                                  className={cn("rounded text-wha-muted hover:text-wha-navy", focusRing)}>
                                  <ExternalLink aria-hidden="true" size={14} />
                                </a>
                              </span>
                            ) : (
                              <span className="text-wha-muted">Business removed</span>
                            )}
                          </Td>
                          <Td>{weekDay(p.week)}</Td>
                          <Td className="text-wha-ink-2">{covers(p)}</Td>
                          <Td right>{aud(p.gross)}</Td>
                          <Td right>{aud(p.fee)}</Td>
                          <Td right className="font-semibold text-wha-navy">
                            {aud(p.amount)}
                          </Td>
                          <Td>
                            {p.transfer_id ? (
                              <span className="font-mono text-xs text-wha-ink-2">{p.transfer_id}</span>
                            ) : (
                              <span className="text-wha-muted">—</span>
                            )}
                          </Td>
                          <Td last>
                            <span className="flex flex-col items-start gap-1">
                              <Pill tone={st.tone}>{st.label}</Pill>
                              <span className="max-w-[260px] truncate text-xs text-wha-muted" title={p.status === "failed" ? (p.error ?? undefined) : undefined}>
                                {p.status === "failed" && p.error
                                  ? p.error
                                  : p.paid_at
                                    ? `Paid ${dayTime(p.paid_at)}`
                                    : `Created ${dayTime(p.created_at)}`}
                              </span>
                            </span>
                          </Td>
                        </Tr>
                      );
                    })
                  )}
                </tbody>
              </Table>
            </div>
            {!isPending && rows.length === 0 ? (
              <EmptyState>{search ? "No payouts match your search." : EMPTY[tab]}</EmptyState>
            ) : null}
            {data && data.total > 0 ? (
              <div className="flex flex-wrap items-center gap-3 border-t border-[#EDF0F6] px-5 py-3 text-[13px] text-wha-muted">
                <span className="flex-1">
                  Page {num(data.page)} of {num(pages)} · {num(data.total)} in total · times are Sydney time
                </span>
                <Btn size="sm" disabled={page <= 1 || isFetching} onClick={() => setPage((n) => Math.max(1, n - 1))}>
                  Previous
                </Btn>
                <Btn size="sm" disabled={page >= pages || isFetching} onClick={() => setPage((n) => n + 1)}>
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
