"use client";

// Refunds & disputes (design: "disputes"): refund requests customers sent to
// WHA and card chargebacks from Stripe. Open a case to read the conversation,
// write to the customer or the business, and decide. Holding a business's
// payouts while a case is open is not built.

import { useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { num, shortDate } from "../console/format";
import {
  Btn,
  EmptyState,
  ErrorState,
  FilterTabs,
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
  focusRing,
} from "../console/ui";
import { cn } from "@/lib/utils";
import CaseDrawer from "./CaseDrawer";
import { aud, useCases, type CaseRow, type CaseTab } from "./api";

const PER_PAGE = 25;

const EMPTY: Record<CaseTab, string> = {
  open: "No open cases.",
  waiting: "No cases are waiting on anyone.",
  resolved: "No cases have been resolved yet.",
};

/** Days until a chargeback's evidence deadline, in words. */
function deadlineText(c: CaseRow): { text: string; late: boolean } | null {
  if (!c.deadline) return null;
  const days = Math.ceil((new Date(c.deadline).getTime() - Date.now()) / 86_400_000);
  if (c.status === "resolved") return { text: shortDate(c.deadline), late: false };
  if (days < 0) return { text: `${shortDate(c.deadline)} · passed`, late: true };
  return { text: `${shortDate(c.deadline)} · ${days === 0 ? "today" : days === 1 ? "1 day" : `${days} days`}`, late: days <= 2 };
}

export default function DisputesAdmin() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  // ?case=<id> opens that case (links from the notification bell).
  const openId = params.get("case");

  const [tab, setTab] = useState<CaseTab>("open");
  const [q, setQ] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  useEffect(() => {
    const t = setTimeout(() => {
      setSearch(q.trim());
      setPage(1);
    }, 350);
    return () => clearTimeout(t);
  }, [q]);

  const list = useCases({ tab, search, page, perPage: PER_PAGE });
  const counts = list.data?.counts;
  const rows = list.data?.data ?? [];
  const totalPages = list.data?.total_pages ?? 1;

  const show = (id: string | null) => router.replace(id ? `${pathname}?case=${id}` : pathname, { scroll: false });

  return (
    <>
      <PageHeader title="Refunds & disputes" sub="Refund requests customers sent to WHA, and card chargebacks from banks." />

      <div className="flex flex-wrap items-center gap-3">
        <FilterTabs<CaseTab>
          label="Case status"
          tabs={[
            { key: "open", label: "Open", count: counts?.open },
            { key: "waiting", label: "Waiting on someone", count: counts?.waiting },
            { key: "resolved", label: "Resolved", count: counts?.resolved },
          ]}
          value={tab}
          onChange={(k) => {
            setTab(k);
            setPage(1);
          }}
        />
        <span className="flex-1" />
        <SearchField value={q} onChange={setQ} label="Search case, customer or business" />
      </div>

      <TableCard label="Cases">
        {list.isPending ? (
          <LoadingState label="Loading cases" />
        ) : list.isError ? (
          <ErrorState onRetry={() => list.refetch()} what="the cases" />
        ) : rows.length === 0 ? (
          <EmptyState>{search ? "No cases match this search." : EMPTY[tab]}</EmptyState>
        ) : (
          <div className={cn("transition-opacity", list.isPlaceholderData && "opacity-60")} aria-busy={list.isPlaceholderData}>
            <Table>
              <THead>
                <Th first>Case</Th>
                <Th>Customer</Th>
                <Th>Business</Th>
                <Th>Booking</Th>
                <Th right>Amount</Th>
                <Th>Opened</Th>
                <Th>Deadline</Th>
              </THead>
              <tbody>
                {rows.map((c) => {
                  const due = deadlineText(c);
                  return (
                    <Tr key={c.id}>
                      <Td first>
                        <span className="flex flex-col items-start gap-1">
                          <button
                            type="button"
                            onClick={() => show(c.id)}
                            className={cn("rounded font-semibold text-wha-blue-dark underline-offset-2 hover:underline", focusRing)}>
                            {c.case_number}
                          </button>
                          <span className="flex flex-wrap gap-1.5">
                            <Pill tone={c.kind === "chargeback" ? "amber" : "blue"}>{c.kind === "chargeback" ? "Chargeback" : "Refund request"}</Pill>
                            {c.status === "waiting" && c.waiting_on ? <Pill>Waiting on {c.waiting_on}</Pill> : null}
                          </span>
                        </span>
                      </Td>
                      <Td>
                        {c.customer ? (
                          <WhoCell name={c.customer.name || c.customer.email || "Customer"} sub={c.customer.email} src={c.customer.image} />
                        ) : (
                          <span className="text-wha-muted">No WHA account</span>
                        )}
                      </Td>
                      <Td>
                        {c.business ? (
                          <WhoCell name={c.business.name || "Business"} src={c.business.image} square />
                        ) : (
                          <span className="text-wha-muted">Not matched</span>
                        )}
                      </Td>
                      <Td>
                        {c.subject ? (
                          <span className="flex flex-col">
                            <span className="font-medium text-wha-navy">{c.subject.ref ?? "—"}</span>
                            <span className="text-xs text-wha-muted">{c.subject.type === "booking" ? "Booking" : "Ticket order"}</span>
                          </span>
                        ) : (
                          <span className="text-wha-muted">Not matched</span>
                        )}
                      </Td>
                      <Td right className="font-semibold text-wha-navy">
                        {c.currency === "AUD" ? aud(c.amount) : `${c.amount.toFixed(2)} ${c.currency}`}
                      </Td>
                      <Td>{shortDate(c.opened_at)}</Td>
                      <Td last className={cn(due?.late && "font-semibold text-[#B42318]")}>
                        {due ? due.text : <span className="text-wha-muted">—</span>}
                      </Td>
                    </Tr>
                  );
                })}
              </tbody>
            </Table>
          </div>
        )}
        {list.data && list.data.total > 0 ? (
          <div className="flex flex-wrap items-center gap-3 border-t border-[#EDF0F6] px-5 py-3 text-[13px] text-wha-muted">
            <span className="flex-1">
              {num(list.data.total)} {list.data.total === 1 ? "case" : "cases"} · page {num(list.data.page)} of {num(totalPages)}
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

      <p className="m-0 text-[13px] text-wha-muted">
        The deadline is the bank’s date for evidence on a chargeback. Refund requests have no deadline.
      </p>

      {/* A new drawer per case, so its forms start empty. */}
      <CaseDrawer key={openId ?? "none"} id={openId} onClose={() => show(null)} />
    </>
  );
}
