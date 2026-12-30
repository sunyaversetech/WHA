"use client";

// Reviews & reports (design: "moderation"): reviews, businesses and events
// that signed-in people reported. Open a report to keep the content, hide or
// remove a review, or close a listing report with a note. There is no
// automatic filter and photos can't be reported yet.

import { useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Star } from "lucide-react";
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
import ReportDrawer from "./ReportDrawer";
import { REASON_LABEL, statusOf, useReports, type ReportRow, type ReportTab } from "./api";

const PER_PAGE = 25;

function ContentCell({ r, onOpen }: { r: ReportRow; onOpen: () => void }) {
  const c = r.content;
  const title =
    c.kind === "review"
      ? c.text || "Review"
      : c.name || (c.kind === "business" ? "Business" : "Event");
  return (
    <span className="flex max-w-[340px] flex-col items-start gap-1">
      <button
        type="button"
        onClick={onOpen}
        className={cn("max-w-full truncate rounded text-left font-semibold text-wha-blue-dark underline-offset-2 hover:underline", focusRing)}>
        {c.kind === "review" ? `“${title}”` : title}
      </button>
      <span className="flex flex-wrap items-center gap-1.5 text-xs text-wha-muted">
        <span>{c.kind === "review" ? "Review" : c.kind === "business" ? "Business listing" : "Event listing"}</span>
        {c.kind === "review" && c.rating !== null ? (
          <span className="inline-flex items-center gap-0.5">
            · {c.rating}
            <Star aria-hidden="true" size={11} className="fill-[#F5B400] text-[#F5B400]" />
            <span className="sr-only">out of 5</span>
          </span>
        ) : null}
        {r.reports_count > 1 ? <span>· {r.reports_count} reports</span> : null}
        {c.kind === "review" && !c.exists ? <span>· deleted</span> : null}
      </span>
    </span>
  );
}

export default function ModerationAdmin() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  // ?report=<id> opens that report (links from the notification bell).
  const openId = params.get("report");

  const [tab, setTab] = useState<ReportTab>("open");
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

  const list = useReports({ tab, search, page, perPage: PER_PAGE });
  const counts = list.data?.counts;
  const rows = list.data?.data ?? [];
  const totalPages = list.data?.total_pages ?? 1;

  const show = (id: string | null) => router.replace(id ? `${pathname}?report=${id}` : pathname, { scroll: false });

  return (
    <>
      <PageHeader title="Reviews & reports" sub="Reviews, businesses and events that people reported to WHA." />

      <div className="flex flex-wrap items-center gap-3">
        <FilterTabs<ReportTab>
          label="Report status"
          tabs={[
            { key: "open", label: "Open", count: counts?.open },
            { key: "done", label: "Done", count: counts?.done },
          ]}
          value={tab}
          onChange={(k) => {
            setTab(k);
            setPage(1);
          }}
        />
        <span className="flex-1" />
        <SearchField value={q} onChange={setQ} label="Search words, person or business" />
      </div>

      <TableCard label="Reports">
        {list.isPending ? (
          <LoadingState label="Loading reports" />
        ) : list.isError ? (
          <ErrorState onRetry={() => list.refetch()} what="the reports" />
        ) : rows.length === 0 ? (
          <EmptyState>{search ? "No reports match this search." : tab === "open" ? "Nothing is waiting for review." : "No reports have been closed yet."}</EmptyState>
        ) : (
          <div className={cn("transition-opacity", list.isPlaceholderData && "opacity-60")} aria-busy={list.isPlaceholderData}>
            <Table>
              <THead>
                <Th first>Content</Th>
                <Th>Business</Th>
                <Th>Reason</Th>
                <Th>Reported by</Th>
                <Th>When</Th>
                <Th>Status</Th>
              </THead>
              <tbody>
                {rows.map((r) => {
                  const s = statusOf(r);
                  return (
                    <Tr key={r.id}>
                      <Td first>
                        <ContentCell r={r} onOpen={() => show(r.id)} />
                      </Td>
                      <Td>
                        {r.business ? <WhoCell name={r.business.name || "Business"} src={r.business.image} square /> : <span className="text-wha-muted">Not found</span>}
                      </Td>
                      <Td>{REASON_LABEL[r.reason] ?? r.reason}</Td>
                      <Td>
                        {r.reporter ? (
                          <WhoCell name={r.reporter.name || r.reporter.email || "Customer"} sub={r.reporter.email} src={r.reporter.image} />
                        ) : (
                          <span className="text-wha-muted">Account deleted</span>
                        )}
                      </Td>
                      <Td>{shortDate(r.created_at)}</Td>
                      <Td last>
                        <Pill tone={s.tone}>{s.label}</Pill>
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
              {num(list.data.total)} {list.data.total === 1 ? "report" : "reports"} · page {num(list.data.page)} of {num(totalPages)}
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
        Only reports from signed-in people show here. Nothing is flagged automatically, and photos can’t be reported yet.
      </p>

      <ReportDrawer key={openId ?? "none"} id={openId} onClose={() => show(null)} />
    </>
  );
}
