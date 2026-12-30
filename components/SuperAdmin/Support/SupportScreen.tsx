"use client";

// Support tickets (design: "support"): help requests from the website and the
// app. Tabs by who the ticket is waiting on, a table, and a drawer with the
// conversation, a reply box and the assign / priority / status controls.
// The design's "Satisfaction" tile is left out: nobody is asked to rate
// support, so there is nothing to show.

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { num, shortDate } from "../console/format";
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
} from "../console/ui";
import { cn } from "@/lib/utils";
import TicketDrawer from "./TicketDrawer";
import { useTickets, type TicketStatus } from "./api";
import { CATEGORY, PRIORITY, duration, since } from "./labels";

const PER_PAGE = 25;

const TABS: { key: TicketStatus; label: string }[] = [
  { key: "open", label: "Open" },
  { key: "waiting", label: "Waiting" },
  { key: "solved", label: "Solved" },
];

const EMPTY: Record<TicketStatus, string> = {
  open: "No tickets are waiting on WHA.",
  waiting: "No tickets are waiting on the person who wrote in.",
  solved: "No solved tickets yet.",
};

function useDebounced(value: string, ms = 300) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

/** The time now, refreshed each minute so "waiting" times stay right. */
function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);
  return now;
}

function SkeletonRows() {
  return (
    <>
      {Array.from({ length: 6 }, (_, r) => (
        <tr key={r} className="border-t border-[#EDF0F6]">
          {Array.from({ length: 5 }, (_, c) => (
            <td key={c} className={cn("py-3", c === 0 ? "pl-5 pr-2" : c === 4 ? "pl-2 pr-5" : "px-2")}>
              <div className="h-9 animate-pulse rounded-lg bg-[#EDF2FA]" />
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}

export default function SupportScreen() {
  // ?ticket=<id> (from the admin bell) opens that ticket.
  const linked = useSearchParams().get("ticket");
  const [openId, setOpenId] = useState<string | null>(linked && /^[a-f0-9]{24}$/i.test(linked) ? linked : null);
  // A second bell link while this screen is already open.
  const [seenLink, setSeenLink] = useState(linked);
  if (linked !== seenLink) {
    setSeenLink(linked);
    if (linked && /^[a-f0-9]{24}$/i.test(linked)) setOpenId(linked);
  }
  const [tab, setTab] = useState<TicketStatus>("open");
  const [mine, setMine] = useState(false);
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const search = useDebounced(q.trim());
  const now = useNow();

  const { data, isPending, isError, isPlaceholderData, isFetching, refetch } = useTickets({ tab, search, mine, page, perPage: PER_PAGE });
  const rows = data?.data ?? [];
  const pages = data?.total_pages ?? 1;
  const tiles = data?.tiles;
  const narrowed = !!search || mine;

  return (
    <>
      <PageHeader title="Support tickets" sub="Help requests from the app and website" />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <KpiTile label="Open tickets" value={tiles ? num(tiles.open) : "—"} sub="Waiting on WHA" />
        <KpiTile
          label="First reply"
          value={tiles && tiles.first_reply_median_minutes !== null ? duration(tiles.first_reply_median_minutes) : "—"}
          sub={
            tiles && tiles.first_reply_sample > 0
              ? `Median over ${num(tiles.first_reply_sample)} ticket${tiles.first_reply_sample === 1 ? "" : "s"} first answered in the last 30 days`
              : "No first replies in the last 30 days"
          }
        />
        <KpiTile label="Solved" value={tiles ? num(tiles.solved_30d) : "—"} sub="In the last 30 days" />
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <FilterTabs
          label="Ticket status"
          tabs={TABS.map((t) => ({ ...t, count: data?.counts[t.key] }))}
          value={tab}
          onChange={(k) => {
            setTab(k);
            setPage(1);
          }}
        />
        <button
          type="button"
          aria-pressed={mine}
          onClick={() => {
            setMine((m) => !m);
            setPage(1);
          }}
          className={cn(
            "h-9 rounded-full border-[1.5px] px-3.5 text-sm font-semibold transition-colors",
            mine ? "border-wha-blue bg-wha-ice text-wha-blue-dark" : "border-wha-line bg-white text-wha-navy hover:border-wha-line-2",
            focusRing,
          )}>
          Assigned to me
        </button>
        <span className="flex-1" />
        <SearchField
          value={q}
          onChange={(v) => {
            setQ(v);
            setPage(1);
          }}
          label="Search number, subject, name or email"
        />
      </div>

      <TableCard label="Support tickets">
        {isError ? (
          <ErrorState onRetry={() => refetch()} what="support tickets" />
        ) : (
          <>
            <div role={isPending ? "status" : undefined} aria-label={isPending ? "Loading support tickets" : undefined}>
              <Table>
                <THead>
                  <Th first>Ticket</Th>
                  <Th>From</Th>
                  <Th>Priority</Th>
                  <Th>Assigned</Th>
                  <Th>{tab === "solved" ? "Solved" : "Waiting"}</Th>
                </THead>
                <tbody className={cn(isPlaceholderData && "opacity-50 transition-opacity")} aria-busy={isFetching}>
                  {isPending ? (
                    <SkeletonRows />
                  ) : (
                    rows.map((t) => (
                      <Tr key={t.id}>
                        <Td first>
                          <button
                            type="button"
                            onClick={() => setOpenId(t.id)}
                            aria-label={`Open ticket ${t.number}: ${t.subject}`}
                            className={cn("flex min-w-0 flex-col rounded text-left", focusRing)}>
                            <span className="max-w-[340px] truncate font-semibold text-wha-navy hover:underline">{t.subject}</span>
                            <span className="text-xs text-wha-muted">
                              <span className="font-label">{t.number}</span> · {CATEGORY[t.category] ?? t.category}
                            </span>
                          </button>
                        </Td>
                        <Td>
                          <span className="flex min-w-0 flex-col">
                            <span className="max-w-[220px] truncate">{t.from.name}</span>
                            <span className="max-w-[220px] truncate text-xs text-wha-muted">
                              {t.who === "business" ? `Business${t.from.business?.name ? ` · ${t.from.business.name}` : ""}` : t.from.user_id ? "Customer" : "Not signed in"}
                            </span>
                          </span>
                        </Td>
                        <Td>
                          <Pill tone={PRIORITY[t.priority].tone}>{PRIORITY[t.priority].label}</Pill>
                        </Td>
                        <Td>
                          {t.assigned_to ? (
                            t.assigned_to.name ?? <span className="text-wha-muted">Admin removed</span>
                          ) : (
                            <span className="text-wha-muted">Nobody</span>
                          )}
                        </Td>
                        <Td last>
                          {tab === "solved" ? (
                            shortDate(t.solved_at ?? t.last_message_at)
                          ) : (
                            <span className="flex flex-col">
                              <span>{since(t.last_message_at, now)}</span>
                              <span className="text-xs text-wha-muted">
                                {t.last_message_from === "admin" ? "since WHA replied" : "since they wrote"}
                              </span>
                            </span>
                          )}
                        </Td>
                      </Tr>
                    ))
                  )}
                </tbody>
              </Table>
            </div>
            {!isPending && rows.length === 0 ? (
              <EmptyState>{narrowed ? "No tickets match." : EMPTY[tab]}</EmptyState>
            ) : null}
            {data && data.total > 0 ? (
              <div className="flex flex-wrap items-center gap-3 border-t border-[#EDF0F6] px-5 py-3 text-[13px] text-wha-muted">
                <span className="flex-1">
                  Page {num(data.page)} of {num(pages)} · {num(data.total)} in total
                  {tab === "open" ? " · longest wait first" : ""}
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

      <TicketDrawer id={openId} onClose={() => setOpenId(null)} />
    </>
  );
}
