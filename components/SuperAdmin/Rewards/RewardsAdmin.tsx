"use client";

// Rewards points (design: "rewards"): totals over the points ledger, the
// ledger itself, and adding or removing points for one customer. Earn/spend
// rules and bonus campaigns from the design are fixed in code today
// (server/lib/points.ts), so there is nothing to edit here yet.

import { useEffect, useState } from "react";
import { num, shortDate } from "../console/format";
import {
  Btn,
  EmptyState,
  ErrorState,
  FilterTabs,
  KpiTile,
  LoadingState,
  PageHeader,
  Pill,
  SearchField,
  Table,
  TableCard,
  Td,
  Th,
  THead,
  Tr,
  WhoCell,
  type Tone,
} from "../console/ui";
import { cn } from "@/lib/utils";
import AdjustPointsDrawer from "./AdjustPointsDrawer";
import { aud, useLedger, type LedgerEntry, type LedgerKind, type LedgerState } from "./api";

const PER_PAGE = 25;

const KIND_TABS: { key: LedgerKind | "all"; label: string }[] = [
  { key: "all", label: "All" },
  { key: "earn", label: "Earned" },
  { key: "spend", label: "Used" },
  { key: "adjustment", label: "Adjustments" },
];

const STATE: Record<LedgerState, { label: string; tone: Tone }> = {
  landed: { label: "Landed", tone: "green" },
  pending: { label: "Pending", tone: "amber" },
  void: { label: "Cancelled", tone: "grey" },
  spent: { label: "Used", tone: "navy" },
  held: { label: "Held for a payment", tone: "amber" },
  released: { label: "Given back", tone: "grey" },
};

const SOURCE: Record<string, string> = {
  booking: "Booking",
  ticket: "Tickets",
  review: "Review",
  refund: "Refund",
  adjustment: "Adjustment",
};

function what(e: LedgerEntry): string {
  const source = SOURCE[e.source_type] ?? e.source_type;
  return e.adjustment ? source : `${source} · ${e.kind === "earn" ? "earned" : "used"}`;
}

export default function RewardsAdmin() {
  const [kind, setKind] = useState<LedgerKind | "all">("all");
  const [q, setQ] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [adjusting, setAdjusting] = useState(false);
  // A new key each time the form opens, so it always starts empty.
  const [formKey, setFormKey] = useState(0);

  // Search after a pause in typing, not on every key.
  useEffect(() => {
    const t = setTimeout(() => {
      setSearch(q.trim());
      setPage(1);
    }, 350);
    return () => clearTimeout(t);
  }, [q]);

  const ledger = useLedger({ search, kind: kind === "all" ? "" : kind, page, perPage: PER_PAGE });
  const totals = ledger.data?.totals;
  const rows = ledger.data?.data ?? [];
  const totalPages = ledger.data?.total_pages ?? 1;
  const filtered = !!search || kind !== "all";
  const tile = (v: number | undefined) => (v === undefined ? "…" : num(v));

  return (
    <>
      <PageHeader
        title="Rewards points"
        sub="Points customers have earned and used. 100 points = A$1 off; WHA pays for points used."
        actions={
          <Btn
            variant="primary"
            onClick={() => {
              setFormKey((k) => k + 1);
              setAdjusting(true);
            }}>
            Adjust points
          </Btn>
        }
      />

      {!ledger.isError ? (
        <div className="grid grid-cols-2 gap-3.5 xl:grid-cols-4">
          <KpiTile
            label="Points given out"
            value={tile(totals?.issued)}
            sub={totals ? `${num(totals.pending)} more pending` : undefined}
            subTone={totals?.pending ? "amber" : "muted"}
          />
          <KpiTile label="Points used" value={tile(totals?.spent)} sub={totals ? `Worth ${aud(totals.spent / 100)}` : undefined} />
          <KpiTile
            label="Owed to customers"
            value={tile(totals?.outstanding)}
            sub={totals ? `Worth ${aud(totals.outstanding_value)}` : undefined}
          />
          <KpiTile label="Customers with points" value={tile(totals?.holders)} />
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        <FilterTabs
          label="Entry type"
          tabs={KIND_TABS}
          value={kind}
          onChange={(k) => {
            setKind(k);
            setPage(1);
          }}
        />
        <span className="flex-1" />
        <SearchField value={q} onChange={setQ} label="Search customer name or email" />
      </div>

      <TableCard label="Points ledger">
        {ledger.isPending ? (
          <LoadingState label="Loading the points ledger" />
        ) : ledger.isError ? (
          <ErrorState onRetry={() => ledger.refetch()} what="the points ledger" />
        ) : rows.length === 0 ? (
          <EmptyState>
            {filtered ? "No ledger entries match this search." : "No points have been earned or used yet."}
          </EmptyState>
        ) : (
          <div className={cn("transition-opacity", ledger.isPlaceholderData && "opacity-60")} aria-busy={ledger.isPlaceholderData}>
            <Table>
              <THead>
                <Th first>Customer</Th>
                <Th>Entry</Th>
                <Th>Type</Th>
                <Th right>Points</Th>
                <Th>Status</Th>
                <Th>Date</Th>
              </THead>
              <tbody>
                {rows.map((e) => (
                  <Tr key={e.id}>
                    <Td first>
                      {e.customer ? (
                        <WhoCell name={e.customer.name || e.customer.email || "Customer"} sub={e.customer.email} src={e.customer.image} />
                      ) : (
                        <span className="text-wha-muted">Account deleted</span>
                      )}
                    </Td>
                    <Td>
                      <span className="flex flex-col">
                        <span className="max-w-[320px] truncate font-semibold text-wha-navy">{e.title}</span>
                        <span className="max-w-[320px] truncate text-xs text-wha-muted">
                          {e.adjustment
                            ? [e.note, e.adjusted_by ? `by ${e.adjusted_by.name || e.adjusted_by.email || "an admin"}` : null]
                                .filter(Boolean)
                                .join(" · ")
                            : e.sub}
                        </span>
                      </span>
                    </Td>
                    <Td>{what(e)}</Td>
                    <Td right className={cn("font-semibold", e.points < 0 ? "text-[#B42318]" : "text-[#1C7A45]")}>
                      {e.points > 0 ? "+" : "−"}
                      {num(Math.abs(e.points))}
                    </Td>
                    <Td>
                      <Pill tone={STATE[e.state].tone}>{STATE[e.state].label}</Pill>
                      {e.state === "pending" && e.lands_at ? (
                        <span className="ml-2 text-xs text-wha-muted">lands {shortDate(e.lands_at)}</span>
                      ) : null}
                    </Td>
                    <Td last>{shortDate(e.created_at)}</Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
          </div>
        )}
        {ledger.data && ledger.data.total > 0 ? (
          <div className="flex flex-wrap items-center gap-3 border-t border-[#EDF0F6] px-5 py-3 text-[13px] text-wha-muted">
            <span className="flex-1">
              {num(ledger.data.total)} {ledger.data.total === 1 ? "entry" : "entries"} · page {num(ledger.data.page)} of{" "}
              {num(totalPages)}
            </span>
            <Btn size="sm" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
              Previous
            </Btn>
            <Btn size="sm" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>
              Next
            </Btn>
          </div>
        ) : null}
      </TableCard>

      <AdjustPointsDrawer key={formKey} open={adjusting} onClose={() => setAdjusting(false)} />
    </>
  );
}
