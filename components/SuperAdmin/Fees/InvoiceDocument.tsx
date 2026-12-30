"use client";

// A printable invoice for WHA fees: the same document in the admin console
// and in a business's dashboard. Everything shown was stored on the invoice
// when it was issued. When printing, only the invoice itself is printed (the
// page around it is hidden), sized for A4.

import { Printer } from "lucide-react";
import { formatAbn } from "@/lib/platform-settings";
import type { FeeInvoiceDetail } from "@/server/lib/feeInvoices";

export type InvoiceDoc = Omit<FeeInvoiceDetail, "issued_by_name">;

const aud = (v: number) => `A$${v.toLocaleString("en-AU", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const sydneyDay = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric", timeZone: "Australia/Sydney" }) : "—";

function plainDay(ymd: string) {
  const [y, m, d] = ymd.slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return ymd;
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

function monthName(month: string) {
  const [y, m] = month.split("-").map(Number);
  if (!y || !m) return month;
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-AU", { month: "long", year: "numeric", timeZone: "UTC" });
}

const PRINT_CSS = `
@page { size: A4; margin: 14mm; }
@media print {
  body * { visibility: hidden !important; }
  #wha-fee-invoice, #wha-fee-invoice * { visibility: visible !important; }
  #wha-fee-invoice { position: absolute !important; left: 0; top: 0; width: 100% !important; max-width: none !important; margin: 0 !important; padding: 0 !important; border: 0 !important; box-shadow: none !important; }
  html, body { background: #fff !important; }
}`;

function Party({ heading, name, abn, address, email, missingName }: { heading: string; name: string; abn: string; address: string; email?: string; missingName: string }) {
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-1 text-sm leading-5 text-[#253247]">
      <span className="text-xs font-semibold uppercase tracking-[1.2px] text-[#6B7A90]">{heading}</span>
      <span className="break-words text-base font-bold text-[#051E3A]">{name || missingName}</span>
      {abn ? <span>ABN {formatAbn(abn)}</span> : null}
      {address ? <span className="whitespace-pre-line break-words">{address}</span> : null}
      {email ? <span className="break-words">{email}</span> : null}
    </div>
  );
}

export default function InvoiceDocument({ invoice, backLink }: { invoice: InvoiceDoc; backLink?: React.ReactNode }) {
  const title = invoice.gst_registered ? "Tax invoice" : "Invoice";
  const cell = "border-b border-[#E3E9F2] px-2 py-2.5";

  return (
    <div className="flex flex-col gap-4">
      <style>{PRINT_CSS}</style>
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">{backLink}</div>
        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex h-10 items-center gap-2 rounded-full bg-[#051E3A] px-[18px] text-sm font-semibold text-white hover:bg-[#0B2E55] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3771DB]">
          <Printer aria-hidden="true" size={16} />
          Print or save as PDF
        </button>
      </div>

      <article id="wha-fee-invoice" aria-label={`${title} ${invoice.number}`} className="mx-auto w-full max-w-[820px] rounded-2xl border border-[#E8EDF5] bg-white p-6 text-[#253247] sm:p-10">
        <header className="flex flex-wrap items-start gap-4 border-b-2 border-[#051E3A] pb-5">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <h1 className="m-0 text-[28px] font-bold leading-tight text-[#051E3A]">{title}</h1>
            <span className="text-sm text-[#6B7A90]">WHA fees for {monthName(invoice.month)}</span>
          </div>
          <dl className="m-0 grid grid-cols-[auto_auto] gap-x-4 gap-y-1 text-sm">
            <dt className="text-[#6B7A90]">Invoice number</dt>
            <dd className="m-0 text-right font-semibold text-[#051E3A]">{invoice.number}</dd>
            <dt className="text-[#6B7A90]">Issued</dt>
            <dd className="m-0 text-right font-semibold text-[#051E3A]">{sydneyDay(invoice.issued_at)}</dd>
            <dt className="text-[#6B7A90]">Period</dt>
            <dd className="m-0 text-right font-semibold text-[#051E3A]">
              {plainDay(invoice.period_from)} to {plainDay(invoice.period_to)}
            </dd>
          </dl>
        </header>

        <div className="flex flex-wrap gap-8 py-6">
          <Party heading="From" name={invoice.supplier.name} abn={invoice.supplier.abn} address={invoice.supplier.address} email={invoice.supplier.email} missingName="—" />
          <Party heading="To" name={invoice.recipient.name} abn={invoice.recipient.abn} address={invoice.recipient.address} missingName="Business name not on record" />
        </div>

        <p className="m-0 pb-3 text-sm leading-5">
          WHA platform fees taken from payouts paid between {plainDay(invoice.period_from)} and {plainDay(invoice.period_to)}.
        </p>

        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="bg-[#F4F7FC] text-left text-xs text-[#6B7A90]">
              <th scope="col" className="px-2 py-2.5 font-semibold">
                Payout
              </th>
              <th scope="col" className="px-2 py-2.5 font-semibold">
                Paid on
              </th>
              <th scope="col" className="px-2 py-2.5 text-right font-semibold">
                Sales in the payout
              </th>
              <th scope="col" className="px-2 py-2.5 text-right font-semibold">
                WHA fee{invoice.gst_registered ? " (incl. GST)" : ""}
              </th>
            </tr>
          </thead>
          <tbody>
            {invoice.lines.map((l) => (
              <tr key={l.payout_id}>
                <td className={cell}>Week of {plainDay(l.week)}</td>
                <td className={cell}>{sydneyDay(l.paid_at)}</td>
                <td className={`${cell} text-right`}>{aud(l.gross)}</td>
                <td className={`${cell} text-right font-semibold text-[#051E3A]`}>{aud(l.fee)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="flex justify-end pt-5">
          <dl className="m-0 grid w-full max-w-[380px] grid-cols-[1fr_auto] gap-x-6 gap-y-2 text-sm">
            <dt className="text-[#6B7A90]">Sales in these payouts</dt>
            <dd className="m-0 text-right">{aud(invoice.gross_total)}</dd>
            <dt className="border-t border-[#E3E9F2] pt-2 text-base font-bold text-[#051E3A]">Total WHA fees{invoice.gst_registered ? " (incl. GST)" : ""}</dt>
            <dd className="m-0 border-t border-[#E3E9F2] pt-2 text-right text-base font-bold text-[#051E3A]">{aud(invoice.fee_total)}</dd>
            {invoice.gst_registered ? (
              <>
                <dt className="text-[#6B7A90]">GST included in the total</dt>
                <dd className="m-0 text-right">{aud(invoice.gst_included)}</dd>
              </>
            ) : null}
          </dl>
        </div>

        <footer className="mt-8 flex flex-col gap-1.5 border-t border-[#E3E9F2] pt-4 text-[13px] leading-5 text-[#4A586C]">
          <span>Nothing to pay: these fees were already taken out of the payouts listed above.</span>
          {invoice.gst_registered ? null : <span>No GST is included in this invoice.</span>}
          {invoice.supplier.email ? <span>Questions about this invoice: {invoice.supplier.email}</span> : null}
        </footer>
      </article>
    </div>
  );
}
