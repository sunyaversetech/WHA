"use client";
// Reports (design: page "reports"): GET /api/mobile/v1/businesses/:id/reports
// (server/lib/reports.ts) for owners and admins.
import { useState } from "react";
import { type Report, useBusinessDetail, useReport } from "./api";
import { downloadCsv, fileSlug, type CsvCell } from "@/lib/csv";
import { Btn, ChipChoice, Notice, PageHeader, Section, StatGrid, StatTile, Tabs } from "./ui";

const RANGES = [
  { value: "today", label: "Today" },
  { value: "7d", label: "Last 7 days" },
  { value: "30d", label: "Last 30 days" },
  { value: "year", label: "This year" },
] as const;
type Range = (typeof RANGES)[number]["value"];
const DEFAULT_TABS = ["Overview", "Sales", "Bookings", "Team", "Deals", "Reviews", "Page"];

/** The report on screen as a spreadsheet: totals, the chart's series, then each list. */
function exportReport(report: Report, business: string | undefined, rangeLabel: string) {
  const rows: CsvCell[][] = [
    [`${report.tab} report`, business ?? ""],
    ["Period", rangeLabel],
    [],
    ["Total", "Value", "Change vs the period before (%)"],
    ...report.kpis.map((k) => [k.label, k.text, k.delta_pct == null ? "" : k.up ? k.delta_pct : -k.delta_pct]),
  ];
  if (report.chart) {
    rows.push([], [report.chart.title, report.chart.total], ["When", "Value"]);
    for (const b of report.chart.bars) rows.push([b.full || b.label, b.text]);
  }
  for (const l of report.lists) {
    rows.push([], [l.title, l.note], ["Item", "Detail", "Value"]);
    for (const r of l.rows) rows.push([r.k, r.sub, r.v]);
  }
  downloadCsv(`wha-${fileSlug(report.tab)}-report-${fileSlug(rangeLabel)}`, rows);
}

export default function ReportsPage() {
  const { data: biz } = useBusinessDetail();
  const staff = biz?.role === "staff";
  const [tab, setTab] = useState("Overview");
  const [range, setRange] = useState<Range>("7d");
  const { data, isPending, error } = useReport(tab, range, !!biz && !staff);
  const tabs = data?.tabs ?? DEFAULT_TABS;
  const loading = !biz || (!staff && isPending);
  const rangeLabel = RANGES.find((r) => r.value === range)?.label ?? range;

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title="Reports" sub="How the business is doing" />
      {staff ? (
        <Notice tone="amber">Reports are for owners and admins of this business.</Notice>
      ) : (
        <>
          <div className="flex flex-col gap-3">
            <Tabs label="Report" value={tab} onSelect={setTab} items={tabs.map((t) => ({ value: t, label: t }))} />
            <ChipChoice label="Period" options={RANGES.map((r) => ({ value: r.value, label: r.label }))} value={range} onChange={setRange} />
          </div>

          {error ? <Notice tone="red">We couldn’t load this report. {(error as Error).message}</Notice> : null}

          <StatGrid>
            {loading
              ? [0, 1, 2, 3].map((i) => <StatTile key={i} k="…" v="" loading />)
              : (data?.kpis ?? []).map((k) => (
                  <StatTile
                    key={k.label}
                    k={k.label}
                    v={k.text}
                    sub={k.delta_pct == null ? "No earlier period to compare" : `${k.up ? "▲" : "▼"} ${Math.abs(k.delta_pct)}% vs the period before`}
                  />
                ))}
          </StatGrid>

          {loading ? (
            <span className="block h-[260px] animate-pulse rounded-2xl bg-[#E2E9F5]" />
          ) : data?.chart ? (
            <Chart chart={data.chart} />
          ) : null}

          {!loading && data?.lists?.length ? (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
              {data.lists.map((l) => (
                <Section key={l.title} title={l.title}>
                  {l.note ? <p className="-mt-1 mb-3 text-xs text-wha-muted">{l.note}</p> : null}
                  {l.rows.length === 0 ? (
                    <p className="m-0 text-sm text-wha-muted">Nothing in this period.</p>
                  ) : (
                    <ul className="m-0 flex list-none flex-col gap-3 p-0">
                      {l.rows.map((r) => (
                        <li key={r.k + r.sub} className="flex flex-col gap-1.5">
                          <span className="flex items-baseline gap-3 text-sm">
                            <span className="min-w-0 flex-1 truncate font-semibold text-wha-navy">{r.k}</span>
                            {r.sub ? <span className="text-xs text-wha-muted">{r.sub}</span> : null}
                            <span className="font-semibold text-wha-navy">{r.v}</span>
                          </span>
                          <span aria-hidden="true" className="block h-1.5 overflow-hidden rounded-full bg-wha-ice">
                            <span className="block h-full rounded-full bg-wha-blue" style={{ width: `${r.pct}%` }} />
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </Section>
              ))}
            </div>
          ) : null}

          <div className="flex flex-wrap items-center gap-3">
            <Btn disabled={loading || !data} onClick={() => data && exportReport(data, biz?.name, rangeLabel)}>
              Download CSV
            </Btn>
            <span className="text-[13px] text-wha-muted">
              The {tab} report for {rangeLabel.toLowerCase()}, as a spreadsheet.
            </span>
          </div>
        </>
      )}
    </div>
  );
}

function Chart({ chart }: { chart: NonNullable<Report["chart"]> }) {
  const max = Math.max(1, ...chart.bars.map((b) => b.value));
  const dense = chart.bars.length > 14;
  return (
    <Section title={chart.title} action={<span className="font-display text-lg font-bold text-wha-navy">{chart.total}</span>}>
      <div className="flex h-[200px] items-end gap-1 border-b border-wha-line sm:gap-2">
        {chart.bars.map((b) => (
          <span key={b.full} role="img" aria-label={`${b.full}: ${b.text}`} title={`${b.full}: ${b.text}`} className="flex h-full flex-1 items-end">
            <span className="block w-full rounded-t-md bg-[#9DB6E3] hover:bg-wha-navy" style={{ height: `${Math.max(b.value ? 3 : 1, Math.round((b.value / max) * 100))}%` }} />
          </span>
        ))}
      </div>
      <div className="mt-1.5 flex gap-1 sm:gap-2" aria-hidden="true">
        {chart.bars.map((b, i) => (
          <span key={b.full} className="flex-1 truncate text-center text-[11px] text-wha-muted">
            {dense && i % 3 !== 0 ? "" : b.label}
          </span>
        ))}
      </div>
    </Section>
  );
}
