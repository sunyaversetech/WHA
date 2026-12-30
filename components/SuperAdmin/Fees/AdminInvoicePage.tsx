"use client";

// One issued invoice, printable, in the admin console.

import Link from "next/link";
import { ErrorState, LoadingState, Panel } from "../console/ui";
import InvoiceDocument from "./InvoiceDocument";
import { useAdminInvoice } from "./api";

export default function AdminInvoicePage({ id }: { id: string }) {
  const invoice = useAdminInvoice(id);
  const back = (
    <Link href="/super-admin/fees?tab=invoices" className="text-sm font-semibold text-wha-blue-dark underline">
      Back to tax invoices
    </Link>
  );

  if (invoice.isPending) {
    return (
      <Panel>
        <LoadingState label="Loading the invoice" />
      </Panel>
    );
  }
  if (invoice.isError) {
    return (
      <div className="flex flex-col gap-4">
        {back}
        <Panel>
          <ErrorState onRetry={() => invoice.refetch()} what="this invoice" />
        </Panel>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-3">
      <InvoiceDocument invoice={invoice.data} backLink={back} />
      {invoice.data.issued_by_name ? <p className="m-0 text-center text-xs text-wha-muted">Issued by {invoice.data.issued_by_name}. Not printed.</p> : null}
    </div>
  );
}
