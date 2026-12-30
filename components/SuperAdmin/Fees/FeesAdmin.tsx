"use client";

// Fees & plans (design: "fees"): what WHA charges, special rates for single
// businesses, and the monthly invoices for WHA fees. Tiles are sums of stored
// payouts and invoices. The design's "Next BAS due" tile is left out: no BAS
// dates are recorded anywhere.

import { useEffect, useState } from "react";
import Link from "next/link";
import { downloadCsv } from "@/lib/csv";
import { formatAbn } from "@/lib/platform-settings";
import { cn } from "@/lib/utils";
import { num, shortDate } from "../console/format";
import {
  Btn,
  BtnLink,
  EmptyState,
  ErrorState,
  Field,
  FilterTabs,
  KpiTile,
  LoadingState,
  Notice,
  PageHeader,
  Panel,
  Pill,
  SearchField,
  Table,
  TableCard,
  Td,
  Th,
  THead,
  Tr,
  inputCls,
  type Tone,
} from "../console/ui";
import AddRateDrawer from "./AddRateDrawer";
import {
  aud,
  dayLabel,
  monthLabel,
  useEndRate,
  useFeesSummary,
  useGenerateInvoices,
  useInvoices,
  useSpecialRates,
  type FeesSummary,
  type RateStatus,
  type SpecialRate,
} from "./api";

const PER_PAGE = 25;

export type FeesTab = "plans" | "rates" | "invoices";

const TABS: { key: FeesTab; label: string }[] = [
  { key: "plans", label: "Plans" },
  { key: "rates", label: "Special rates" },
  { key: "invoices", label: "Tax invoices" },
];

const RATE_STATUS: Record<RateStatus, { label: string; tone: Tone }> = {
  active: { label: "In force", tone: "green" },
  scheduled: { label: "Not started", tone: "blue" },
  ended: { label: "Ended", tone: "grey" },
};

/** The month before "YYYY-MM". */
function previousMonth(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
}

export default function FeesAdmin({ initialTab = "plans" }: { initialTab?: FeesTab }) {
  const [tab, setTab] = useState<FeesTab>(initialTab);
  const summary = useFeesSummary();
  const s = summary.data;
  const t = s?.totals;

  return (
    <>
      <PageHeader title="Fees & plans" sub="What WHA charges, special rates and tax invoices" />

      {!summary.isError ? (
        <div className="grid grid-cols-2 gap-3.5 xl:grid-cols-4">
          <KpiTile
            label="WHA fees this month"
            value={t ? aud(t.this_month.fees) : "…"}
            sub={t ? `${num(t.this_month.payouts)} paid payout${t.this_month.payouts === 1 ? "" : "s"} in ${monthLabel(t.month)}` : undefined}
          />
          <KpiTile label="WHA fees, all time" value={t ? aud(t.all_time.fees) : "…"} sub={t ? `On ${aud(t.all_time.sales)} of sales paid out` : undefined} />
          <KpiTile
            label="Take rate"
            value={t ? (t.take_rate_percent === null ? "—" : `${t.take_rate_percent}%`) : "…"}
            sub={t ? (t.take_rate_percent === null ? "No paid payouts yet" : "WHA fees ÷ sales, on paid payouts") : undefined}
          />
          <KpiTile
            label="GST in issued invoices"
            value={t ? aud(t.invoices.gst_included) : "…"}
            sub={t ? `${num(t.invoices.count)} invoice${t.invoices.count === 1 ? "" : "s"} issued, ${aud(t.invoices.fees)} of fees` : undefined}
          />
        </div>
      ) : (
        <Notice tone="amber">We couldn’t load the fee totals.</Notice>
      )}

      <FilterTabs label="Fees section" tabs={TABS} value={tab} onChange={setTab} />

      {tab === "plans" ? <PlansTab summary={s} loading={summary.isPending} failed={summary.isError} retry={() => summary.refetch()} /> : null}
      {tab === "rates" ? <RatesTab defaultPercent={s?.plan.wha_fee_percent} /> : null}
      {tab === "invoices" ? <InvoicesTab summary={s} /> : null}
    </>
  );
}

// ---- Plans (read only) ----

function PlansTab({ summary, loading, failed, retry }: { summary?: FeesSummary; loading: boolean; failed: boolean; retry: () => void }) {
  const p = summary?.plan;
  return (
    <div className="flex flex-col gap-4">
      <TableCard label="Plans">
        {loading ? (
          <LoadingState label="Loading the plan" />
        ) : failed || !p ? (
          <ErrorState onRetry={retry} what="the plan" />
        ) : (
          <Table>
            <THead>
              <Th first>Plan</Th>
              <Th>Price</Th>
              <Th>WHA fee</Th>
              <Th>Ticket buyers pay</Th>
              <Th>Businesses</Th>
              <Th>Status</Th>
            </THead>
            <tbody>
              <Tr>
                <Td first className="font-semibold text-wha-navy">
                  {p.name}
                </Td>
                <Td>No monthly charge</Td>
                <Td>{p.wha_fee_percent}% of each paid booking or ticket</Td>
                <Td>
                  {aud(p.ticket_fee_per_ticket)} booking fee per ticket + {p.card_surcharge_percent}% card surcharge
                </Td>
                <Td>Up to {p.business_limit} per owner</Td>
                <Td last>
                  <Pill tone="green">Every business is on it</Pill>
                </Td>
              </Tr>
            </tbody>
          </Table>
        )}
      </TableCard>
      <Notice>
        This is the only plan. Paid plans (for owners with more than {p ? p.business_limit : "the free number of"} businesses) are not available yet, so there is
        nothing to change here. These numbers are read from the website’s code; changing them needs a code change.
      </Notice>
      <Panel title="How the fees work">
        <ul className="m-0 flex list-disc flex-col gap-1.5 pl-5 text-sm leading-6 text-wha-ink-2">
          <li>The WHA fee is taken from each weekly payout to a business. It is a share of bookings and tickets paid online through WHA.</li>
          <li>A business with a special rate pays that rate instead, for as long as the rate is in force (see Special rates).</li>
          <li>The ticket booking fee and the card surcharge are added at checkout and paid by the buyer, not the business.</li>
          <li>Each month WHA can issue every business an invoice for the WHA fees taken that month (see Tax invoices).</li>
        </ul>
      </Panel>
    </div>
  );
}

// ---- Special rates ----

function RatesTab({ defaultPercent }: { defaultPercent?: number }) {
  const [status, setStatus] = useState<"current" | "ended">("current");
  const [page, setPage] = useState(1);
  const [adding, setAdding] = useState(false);
  // A new key each time the form opens, so it always starts empty.
  const [formKey, setFormKey] = useState(0);
  const [endingId, setEndingId] = useState<string | null>(null);
  const rates = useSpecialRates({ status, page, perPage: PER_PAGE });
  const end = useEndRate();
  const rows = rates.data?.data ?? [];
  const totalPages = rates.data?.total_pages ?? 1;
  const base = rates.data?.default_fee_percent ?? defaultPercent;

  function endRate(r: SpecialRate) {
    end.mutate(r.id, { onSettled: () => setEndingId(null) });
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <FilterTabs
          label="Which special rates"
          tabs={[
            { key: "current", label: "Current" },
            { key: "ended", label: "Ended" },
          ]}
          value={status}
          onChange={(k) => {
            setStatus(k);
            setPage(1);
            setEndingId(null);
          }}
        />
        <span className="flex-1" />
        <Btn
          variant="primary"
          onClick={() => {
            setFormKey((k) => k + 1);
            setAdding(true);
          }}>
          Add a special rate
        </Btn>
      </div>

      {end.isError ? (
        <p role="alert" className="m-0 text-[13px] font-semibold text-[#B42318]">
          {end.error instanceof Error ? end.error.message : "The special rate wasn’t ended."}
        </p>
      ) : null}

      <TableCard label="Special rates">
        {rates.isPending ? (
          <LoadingState label="Loading special rates" />
        ) : rates.isError ? (
          <ErrorState onRetry={() => rates.refetch()} what="the special rates" />
        ) : rows.length === 0 ? (
          <EmptyState>
            {status === "current"
              ? `No business has a special rate. Every business pays the default${base !== undefined ? ` ${base}%` : ""}.`
              : "No special rate has ended yet."}
          </EmptyState>
        ) : (
          <div className={cn("transition-opacity", rates.isPlaceholderData && "opacity-60")} aria-busy={rates.isPlaceholderData}>
            <Table>
              <THead>
                <Th first>Business</Th>
                <Th right>Rate</Th>
                <Th>Why</Th>
                <Th>From</Th>
                <Th>Until</Th>
                <Th>Status</Th>
                <Th>
                  <span className="sr-only">Actions</span>
                </Th>
              </THead>
              <tbody>
                {rows.map((r) => (
                  <Tr key={r.id}>
                    <Td first>
                      <span className="flex flex-col">
                        <span className="max-w-[240px] truncate font-semibold text-wha-navy">{r.business_name || "Unnamed business"}</span>
                        <span className="text-xs text-wha-muted">Added by {r.created_by_name || "an admin"}</span>
                      </span>
                    </Td>
                    <Td right className="font-semibold text-wha-navy">
                      {r.rate_percent}%
                    </Td>
                    <Td>
                      <span className="block max-w-[300px] truncate" title={r.reason}>
                        {r.reason}
                      </span>
                    </Td>
                    <Td>{shortDate(r.starts_at)}</Td>
                    <Td>
                      {r.ended_early_at ? (
                        <span className="flex flex-col">
                          <span>{shortDate(r.ended_early_at)}</span>
                          <span className="text-xs text-wha-muted">Ended early{r.ended_by_name ? ` by ${r.ended_by_name}` : ""}</span>
                        </span>
                      ) : r.last_day ? (
                        dayLabel(r.last_day)
                      ) : (
                        "No end date"
                      )}
                    </Td>
                    <Td>
                      <Pill tone={RATE_STATUS[r.status].tone}>{RATE_STATUS[r.status].label}</Pill>
                    </Td>
                    <Td last right>
                      {r.status === "ended" ? null : endingId === r.id ? (
                        <span className="inline-flex items-center gap-2">
                          <Btn size="sm" onClick={() => setEndingId(null)} disabled={end.isPending}>
                            Keep
                          </Btn>
                          <Btn size="sm" variant="danger" loading={end.isPending} onClick={() => endRate(r)}>
                            {r.status === "scheduled" ? "Yes, cancel it" : `Yes, back to ${base ?? "the default"}${base !== undefined ? "%" : ""}`}
                          </Btn>
                        </span>
                      ) : (
                        <Btn
                          size="sm"
                          onClick={() => {
                            end.reset();
                            setEndingId(r.id);
                          }}
                          aria-label={`End the special rate for ${r.business_name || "this business"}`}>
                          {r.status === "scheduled" ? "Cancel" : "End now"}
                        </Btn>
                      )}
                    </Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
          </div>
        )}
        {rates.data && rates.data.total > 0 ? (
          <Pager total={rates.data.total} page={rates.data.page} totalPages={totalPages} noun="special rate" onPage={setPage} />
        ) : null}
      </TableCard>

      <p className="m-0 text-[13px] leading-5 text-wha-muted">
        A special rate changes the WHA fee on payouts made while it is in force. Payouts already made are never changed. The business sees its rate
        on its Payouts page.
      </p>

      <AddRateDrawer key={formKey} open={adding} onClose={() => setAdding(false)} defaultPercent={base ?? 0} />
    </div>
  );
}

// ---- Tax invoices ----

function InvoicesTab({ summary }: { summary?: FeesSummary }) {
  const [month, setMonth] = useState("");
  const [q, setQ] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [makeMonth, setMakeMonth] = useState("");
  const [confirming, setConfirming] = useState(false);
  const generate = useGenerateInvoices();

  // Search after a pause in typing, not on every key.
  useEffect(() => {
    const t = setTimeout(() => {
      setSearch(q.trim());
      setPage(1);
    }, 350);
    return () => clearTimeout(t);
  }, [q]);

  const invoices = useInvoices({ month, search, page, perPage: PER_PAGE });
  const rows = invoices.data?.data ?? [];
  const totalPages = invoices.data?.total_pages ?? 1;
  const filtered = !!month || !!search;

  // The newest month that can be invoiced is the one before this (Sydney) month.
  const lastFinished = summary ? previousMonth(summary.totals.month) : "";
  const chosen = makeMonth || lastFinished;
  const company = summary?.company;
  const word = company?.gst_registered ? "tax invoices" : "invoices";

  function run() {
    if (!chosen) return;
    generate.mutate(chosen, {
      onSettled: () => setConfirming(false),
      onSuccess: () => {
        setMonth(chosen);
        setPage(1);
      },
    });
  }

  function exportPage() {
    downloadCsv(`wha-fee-invoices${month ? `-${month}` : ""}`, [
      ["Invoice", "Business", "Period from", "Period to", "WHA fees (A$)", "GST included (A$)", "Payouts", "Issued"],
      ...rows.map((i) => [i.number, i.business_name, i.period_from, i.period_to, i.fee_total.toFixed(2), i.gst_included.toFixed(2), i.payouts, i.issued_at ? i.issued_at.slice(0, 10) : ""]),
    ]);
  }

  return (
    <div className="flex flex-col gap-4">
      <Panel title="Make invoices for a month" aside={company ? (company.gst_registered ? "WHA is registered for GST" : "WHA is not registered for GST") : undefined}>
        <div className="flex flex-col gap-3.5">
          {company && !company.ready ? (
            <Notice tone="amber">
              Invoices can’t be issued yet: the company’s legal name and ABN are not set.{" "}
              <Link href="/super-admin/settings" className="underline">
                Add them in Platform settings (Company)
              </Link>
              .
            </Notice>
          ) : company ? (
            <p className="m-0 text-sm leading-6 text-wha-ink-2">
              One invoice for each business that had WHA fees on payouts paid in the month, from {company.legal_name} (ABN {formatAbn(company.abn)}).{" "}
              {company.gst_registered
                ? "They are tax invoices and show the GST included, one eleventh of the fees."
                : "They show no GST. To issue tax invoices with GST, turn on “Registered for GST” in Platform settings (Company)."}{" "}
              Businesses that already have their invoice for the month are skipped, so it is safe to run again.
            </p>
          ) : null}

          {confirming ? (
            <>
              <Notice tone="amber">
                Issue {word} for {monthLabel(chosen)}? Each gets its own number and appears in the business’s dashboard straight away. An issued invoice
                can’t be changed or deleted.
              </Notice>
              <div className="flex flex-wrap gap-2.5">
                <Btn onClick={() => setConfirming(false)} disabled={generate.isPending}>
                  Back
                </Btn>
                <Btn variant="primary" loading={generate.isPending} onClick={run}>
                  Issue for {monthLabel(chosen)}
                </Btn>
              </div>
            </>
          ) : (
            <div className="flex flex-wrap items-end gap-3">
              <div className="w-[220px]">
                <Field label="Month">
                  <input
                    type="month"
                    value={chosen}
                    max={lastFinished || undefined}
                    onChange={(e) => {
                      setMakeMonth(e.target.value);
                      generate.reset();
                    }}
                    className={inputCls}
                  />
                </Field>
              </div>
              <Btn variant="primary" className="mb-0.5" disabled={!chosen || !company?.ready || (!!lastFinished && chosen > lastFinished)} onClick={() => setConfirming(true)}>
                Make invoices
              </Btn>
              <span className="pb-2.5 text-[13px] text-wha-muted">Only finished months. Months are Sydney time.</span>
            </div>
          )}

          {generate.isError ? (
            <p role="alert" className="m-0 text-[13px] font-semibold text-[#B42318]">
              {generate.error instanceof Error ? generate.error.message : "The invoices weren’t made."}
            </p>
          ) : null}
          {generate.isSuccess ? (
            <Notice tone={generate.data.data.created > 0 ? "green" : "blue"}>
              {monthLabel(generate.data.data.month)}: {generate.data.message}
              {generate.data.data.created > 0 ? `, ${aud(generate.data.data.fee_total)} of WHA fees` : ""}.
              {generate.data.data.created > 0 && generate.data.data.already_issued > 0 ? ` ${num(generate.data.data.already_issued)} were already issued.` : ""}
              {generate.data.data.no_fee > 0 ? ` ${num(generate.data.data.no_fee)} business${generate.data.data.no_fee === 1 ? "" : "es"} had payouts with no WHA fee, so no invoice.` : ""}
            </Notice>
          ) : null}
        </div>
      </Panel>

      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-sm font-semibold text-wha-navy">
          Month
          <input
            type="month"
            value={month}
            onChange={(e) => {
              setMonth(e.target.value);
              setPage(1);
            }}
            className={cn(inputCls, "h-10 w-[180px] rounded-full py-0")}
          />
        </label>
        {month ? (
          <Btn
            size="sm"
            variant="ghost"
            onClick={() => {
              setMonth("");
              setPage(1);
            }}>
            All months
          </Btn>
        ) : null}
        <span className="flex-1" />
        <SearchField value={q} onChange={setQ} label="Search invoice number or business" />
        <Btn disabled={!rows.length} onClick={exportPage}>
          Download this page (CSV)
        </Btn>
      </div>

      <TableCard label="Invoices for WHA fees">
        {invoices.isPending ? (
          <LoadingState label="Loading invoices" />
        ) : invoices.isError ? (
          <ErrorState onRetry={() => invoices.refetch()} what="the invoices" />
        ) : rows.length === 0 ? (
          <EmptyState>{filtered ? "No invoices match this month or search." : "No invoices have been issued yet."}</EmptyState>
        ) : (
          <div className={cn("transition-opacity", invoices.isPlaceholderData && "opacity-60")} aria-busy={invoices.isPlaceholderData}>
            <Table>
              <THead>
                <Th first>Invoice</Th>
                <Th>Business</Th>
                <Th>Period</Th>
                <Th right>WHA fees</Th>
                <Th right>GST included</Th>
                <Th>Issued</Th>
                <Th>
                  <span className="sr-only">Open</span>
                </Th>
              </THead>
              <tbody>
                {rows.map((i) => (
                  <Tr key={i.id}>
                    <Td first className="font-semibold text-wha-navy">
                      {i.number}
                    </Td>
                    <Td>
                      <span className="block max-w-[260px] truncate">{i.business_name || "Name not on record"}</span>
                    </Td>
                    <Td>{monthLabel(i.month)}</Td>
                    <Td right className="font-semibold text-wha-navy">
                      {aud(i.fee_total)}
                    </Td>
                    <Td right>{i.gst_registered ? aud(i.gst_included) : "No GST"}</Td>
                    <Td>{shortDate(i.issued_at)}</Td>
                    <Td last right>
                      <BtnLink size="sm" href={`/super-admin/fees/invoices/${i.id}`}>
                        View
                      </BtnLink>
                    </Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
          </div>
        )}
        {invoices.data && invoices.data.total > 0 ? (
          <Pager
            total={invoices.data.total}
            page={invoices.data.page}
            totalPages={totalPages}
            noun="invoice"
            onPage={setPage}
            extra={`${aud(invoices.data.totals.fee_total)} of fees, ${aud(invoices.data.totals.gst_included)} GST included`}
          />
        ) : null}
      </TableCard>
    </div>
  );
}

function Pager({ total, page, totalPages, noun, onPage, extra }: { total: number; page: number; totalPages: number; noun: string; onPage: (p: number) => void; extra?: string }) {
  return (
    <div className="flex flex-wrap items-center gap-3 border-t border-[#EDF0F6] px-5 py-3 text-[13px] text-wha-muted">
      <span className="flex-1">
        {num(total)} {noun}
        {total === 1 ? "" : "s"}
        {extra ? ` · ${extra}` : ""} · page {num(page)} of {num(totalPages)}
      </span>
      <Btn size="sm" disabled={page <= 1} onClick={() => onPage(Math.max(1, page - 1))}>
        Previous
      </Btn>
      <Btn size="sm" disabled={page >= totalPages} onClick={() => onPage(page + 1)}>
        Next
      </Btn>
    </div>
  );
}
