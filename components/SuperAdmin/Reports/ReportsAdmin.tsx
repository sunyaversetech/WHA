"use client";

// Reports (design: "reports"): month-by-month numbers for the whole
// marketplace, in Sydney time. Only what the data records is shown: refunds,
// promo and points cost, active and repeat customers, and searches or listing
// views from the design are not tracked per month, so they are left out.

import { useState } from "react";
import { Download } from "lucide-react";
import { num } from "../console/format";
import {
  Btn,
  EmptyState,
  ErrorState,
  KpiTile,
  LoadingState,
  PageHeader,
  Panel,
  Table,
  TableCard,
  Td,
  Th,
  THead,
  Tr,
  focusRing,
} from "../console/ui";
import { cn } from "@/lib/utils";
import { useMarketplaceReport, type ReportNumbers, type ReportRow } from "./api";

const RANGES = [6, 12] as const;
type Range = (typeof RANGES)[number];

const aud = (v: number) => `A$${v.toLocaleString("en-AU", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const audShort = (v: number) => `A$${Math.round(v).toLocaleString("en-AU")}`;

// The table and the CSV share these columns, in this order.
const COLUMNS: { key: keyof ReportNumbers; label: string; money?: boolean }[] = [
  { key: "new_customers", label: "New customers" },
  { key: "new_businesses", label: "New businesses" },
  { key: "businesses_live", label: "Went live" },
  { key: "bookings", label: "Service bookings" },
  { key: "bookings_value", label: "Bookings value", money: true },
  { key: "tickets", label: "Tickets sold" },
  { key: "tickets_value", label: "Tickets value", money: true },
  { key: "sales_value", label: "Total value", money: true },
  { key: "wha_fee", label: "WHA fee (payouts)", money: true },
  { key: "ticket_fees", label: "Ticket booking fees", money: true },
  { key: "payouts", label: "Payouts sent" },
  { key: "payouts_amount", label: "Paid out", money: true },
];

/** How the latest full month compares with the one before, in words. */
function change(now: number, before: number, prevLabel: string): { text: string; tone: "muted" | "green" | "amber" } {
  if (before === 0) return { text: now === 0 ? `Same as ${prevLabel}` : `None in ${prevLabel}`, tone: "muted" };
  const pct = Math.round(((now - before) / before) * 100);
  if (pct === 0) return { text: `Same as ${prevLabel}`, tone: "muted" };
  return { text: `${pct > 0 ? "+" : "−"}${Math.abs(pct)}% on ${prevLabel}`, tone: pct > 0 ? "green" : "amber" };
}

function toCsv(rows: ReportRow[], totals: ReportNumbers): string {
  const cell = (v: string | number) => {
    const s = String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const value = (n: ReportNumbers, c: (typeof COLUMNS)[number]) => (c.money ? n[c.key].toFixed(2) : n[c.key]);
  const lines = [
    ["Month", ...COLUMNS.map((c) => (c.money ? `${c.label} (A$)` : c.label))],
    ...rows.map((r) => [r.partial ? `${r.label} (so far)` : r.label, ...COLUMNS.map((c) => value(r, c))]),
    ["Total", ...COLUMNS.map((c) => value(totals, c))],
  ];
  return lines.map((l) => l.map(cell).join(",")).join("\r\n");
}

export default function ReportsAdmin() {
  const [range, setRange] = useState<Range>(6);
  const [sel, setSel] = useState<number | null>(null);
  const report = useMarketplaceReport(range);
  const rows = report.data?.rows ?? [];
  const totals = report.data?.totals;

  // The latest month that has finished, and the one before it.
  const full = rows.filter((r) => !r.partial);
  const last = full[full.length - 1];
  const prev = full[full.length - 2];

  const max = Math.max(1, ...rows.map((r) => r.sales_value));
  const selI = sel !== null && sel < rows.length ? sel : rows.length - 1;
  const selRow = rows[selI];
  const anything = !!totals && Object.values(totals).some((v) => v > 0);

  function download() {
    if (!report.data) return;
    // The BOM makes Excel read the file as UTF-8.
    const blob = new Blob(["\ufeff" + toCsv(report.data.rows, report.data.totals)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `wha-marketplace-report-${report.data.rows[0]?.month ?? ""}-to-${report.data.rows[report.data.rows.length - 1]?.month ?? ""}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  const tiles: { label: string; key: keyof ReportNumbers; money?: boolean }[] = [
    { label: "Bookings and tickets value", key: "sales_value", money: true },
    { label: "Service bookings", key: "bookings" },
    { label: "Tickets sold", key: "tickets" },
    { label: "New customers", key: "new_customers" },
    { label: "New businesses", key: "new_businesses" },
    { label: "Paid out to businesses", key: "payouts_amount", money: true },
  ];

  return (
    <>
      <PageHeader
        title="Reports"
        sub="Monthly numbers for the whole marketplace, in Sydney time"
        actions={
          <>
            <div role="radiogroup" aria-label="Months shown" className="flex gap-1 rounded-full border border-[#E8EDF5] bg-white p-1">
              {RANGES.map((r) => (
                <button
                  key={r}
                  type="button"
                  role="radio"
                  aria-checked={range === r}
                  onClick={() => {
                    setRange(r);
                    setSel(null);
                  }}
                  className={cn(
                    "h-8 rounded-full px-3.5 text-[13px] font-semibold",
                    range === r ? "bg-wha-navy text-white" : "text-wha-navy hover:bg-wha-ice-2",
                    focusRing,
                  )}>
                  {r} months
                </button>
              ))}
            </div>
            <Btn onClick={download} disabled={!report.data || report.isPlaceholderData}>
              <Download aria-hidden="true" size={15} />
              Download CSV
            </Btn>
          </>
        }
      />

      {report.isPending ? (
        <Panel label="Reports">
          <LoadingState label="Loading the report" />
        </Panel>
      ) : report.isError ? (
        <Panel label="Reports">
          <ErrorState onRetry={() => report.refetch()} what="the report" />
        </Panel>
      ) : (
        <div className={cn("flex flex-col gap-5 transition-opacity", report.isPlaceholderData && "opacity-60")} aria-busy={report.isPlaceholderData}>
          {last ? (
            <section aria-label={`${last.label} against the month before`} className="flex flex-col gap-2.5">
              <p className="m-0 text-[13px] text-wha-muted">
                {last.label}, the latest full month{prev ? `, against ${prev.label}` : ""}
              </p>
              <div className="grid grid-cols-2 gap-3.5 md:grid-cols-3 2xl:grid-cols-6">
                {tiles.map((t) => {
                  const c = prev ? change(last[t.key], prev[t.key], prev.label) : null;
                  return (
                    <KpiTile
                      key={t.key}
                      label={t.label}
                      value={t.money ? audShort(last[t.key]) : num(last[t.key])}
                      sub={c?.text}
                      subTone={c?.tone}
                    />
                  );
                })}
              </div>
            </section>
          ) : null}

          <Panel
            title="Bookings and tickets value"
            aside={totals ? `${aud(totals.sales_value)} over ${range} months` : undefined}
            bodyClassName="flex flex-col gap-3">
            {totals && totals.sales_value > 0 ? (
              <>
                <span className="flex items-center gap-3 text-xs text-wha-muted">
                  <span className="flex items-center gap-1.5">
                    <span aria-hidden="true" className="h-2.5 w-2.5 rounded-sm bg-wha-navy" /> Service bookings
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span aria-hidden="true" className="h-2.5 w-2.5 rounded-sm bg-wha-blue" /> Event tickets
                  </span>
                </span>
                <div role="status" className="min-h-[18px] text-[13px] text-wha-ink-2">
                  {selRow
                    ? `${selRow.label}${selRow.partial ? " (so far)" : ""}: ${aud(selRow.bookings_value)} bookings, ${aud(selRow.tickets_value)} tickets`
                    : ""}
                </div>
                <div className="flex h-[200px] items-end gap-2.5 border-b border-[#E3E9F2]">
                  {rows.map((r, i) => (
                    <button
                      key={r.month}
                      type="button"
                      onClick={() => setSel(i)}
                      aria-label={`${r.label}: ${aud(r.bookings_value)} bookings, ${aud(r.tickets_value)} tickets`}
                      aria-pressed={i === selI}
                      className={cn("flex h-full flex-1 flex-col justify-end rounded-t-md", focusRing)}>
                      <span
                        className={cn(
                          "flex w-full flex-col gap-px overflow-hidden rounded-t-md",
                          i === selI ? "opacity-100" : "opacity-80",
                        )}
                        style={{ height: `${(r.sales_value / max) * 100}%`, minHeight: r.sales_value ? 4 : 0 }}>
                        <span className="w-full bg-wha-blue" style={{ flex: r.tickets_value }} />
                        <span className="w-full bg-wha-navy" style={{ flex: r.bookings_value }} />
                      </span>
                    </button>
                  ))}
                </div>
                <div className="-mt-1 flex gap-2.5">
                  {rows.map((r) => (
                    <span key={r.month} className="flex-1 truncate text-center text-xs text-wha-muted">
                      {range === 12 ? r.label.slice(0, 3) : r.label}
                    </span>
                  ))}
                </div>
              </>
            ) : (
              <EmptyState>No bookings or ticket sales in these months yet.</EmptyState>
            )}
          </Panel>

          <TableCard label="Month by month">
            {anything && totals ? (
              <Table>
                <THead>
                  <Th first>Month</Th>
                  {COLUMNS.map((c) => (
                    <Th key={c.key} right>
                      {c.label}
                    </Th>
                  ))}
                </THead>
                <tbody>
                  {rows.map((r) => (
                    <Tr key={r.month}>
                      <Td first className="font-semibold text-wha-navy">
                        {r.label}
                        {r.partial ? <span className="ml-1.5 text-xs font-normal text-wha-muted">so far</span> : null}
                      </Td>
                      {COLUMNS.map((c, i) => (
                        <Td key={c.key} right last={i === COLUMNS.length - 1}>
                          {c.money ? aud(r[c.key]) : num(r[c.key])}
                        </Td>
                      ))}
                    </Tr>
                  ))}
                  <Tr className="bg-[#F7F9FE] font-semibold text-wha-navy">
                    <Td first>Total</Td>
                    {COLUMNS.map((c, i) => (
                      <Td key={c.key} right last={i === COLUMNS.length - 1}>
                        {c.money ? aud(totals[c.key]) : num(totals[c.key])}
                      </Td>
                    ))}
                  </Tr>
                </tbody>
              </Table>
            ) : (
              <EmptyState>Nothing was recorded in these months yet.</EmptyState>
            )}
          </TableCard>

          <p className="m-0 max-w-[900px] text-[13px] leading-5 text-wha-muted">
            Service bookings are counted in the month they take place, leaving out cancelled, refunded and no-show bookings.
            Bookings value is what customers paid in the app (in the month they booked, after deals and refunds) plus what was
            paid at the venue for bookings that went ahead. Tickets value is the ticket price of orders that weren’t refunded,
            without the booking fee or card surcharge. The WHA fee is the 5% taken from payouts, in the month the payout was
            sent, so it trails the sales it comes from. Ticket booking fees are the per-ticket fee buyers pay on top.
          </p>
        </div>
      )}
    </>
  );
}
