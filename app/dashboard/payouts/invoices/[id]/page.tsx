"use client";
// One of this business's invoices for WHA fees, printable. The route
// (GET /api/business/fee-invoices/:id) only answers for the business this
// session acts for, and only to its owners and admins.
import { use } from "react";
import Link from "next/link";
import InvoiceDocument from "@/components/SuperAdmin/Fees/InvoiceDocument";
import { useBizId, useFeeInvoice } from "@/components/Dashboard/v2026/api";
import { Notice } from "@/components/Dashboard/v2026/ui";

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const bizId = useBizId();
  const invoice = useFeeInvoice(id);
  const back = (
    <Link href="/dashboard/payouts" className="text-sm font-semibold text-wha-blue-dark underline">
      Back to payouts
    </Link>
  );

  if (invoice.data) return <InvoiceDocument invoice={invoice.data} backLink={back} />;
  return (
    <div className="flex flex-col gap-4">
      {back}
      {invoice.isError ? (
        <Notice tone="red">We couldn’t open this invoice. {(invoice.error as Error).message}</Notice>
      ) : !bizId ? (
        <Notice tone="amber">Invoices are for owners and admins of a business.</Notice>
      ) : (
        <span role="status" aria-label="Loading the invoice" className="block h-64 animate-pulse rounded-2xl bg-[#E2E9F5]" />
      )}
    </div>
  );
}
