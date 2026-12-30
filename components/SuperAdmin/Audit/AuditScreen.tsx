"use client";

// Audit log (design: "audit"): every action an admin took in the console,
// newest first. Read-only. Lines are never edited or deleted.

import { useEffect, useState } from "react";
import { num } from "../console/format";
import {
  Btn,
  EmptyState,
  ErrorState,
  FilterTabs,
  LoadingState,
  Notice,
  PageHeader,
  Pill,
  SearchField,
  Table,
  TableCard,
  Td,
  Th,
  THead,
  Tr,
  type TabDef,
  type Tone,
} from "../console/ui";
import { cn } from "@/lib/utils";
import { EXPORT_MAX_ROWS, downloadAuditCsv, useAuditLog, type AuditArea, type AuditLine, type AuditTab } from "./api";

const PER_PAGE = 25;

const AREA: Record<AuditArea, { label: string; tone: Tone }> = {
  accounts: { label: "Accounts", tone: "blue" },
  money: { label: "Money", tone: "green" },
  content: { label: "Content", tone: "navy" },
  settings: { label: "Settings", tone: "amber" },
};
const AREA_ORDER: AuditArea[] = ["accounts", "money", "content", "settings"];

const dateCls =
  "h-10 rounded-full border-[1.5px] border-wha-line bg-white px-3.5 text-sm text-wha-navy focus-visible:border-wha-blue focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wha-blue/30";

function when(iso: string): { day: string; time: string } {
  const d = new Date(iso);
  return {
    day: d.toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" }),
    time: d.toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit" }),
  };
}

/** Extra facts on a line as short "name: value" text. */
function detailsText(details: AuditLine["details"]): string {
  if (!details) return "";
  return Object.entries(details)
    .map(([k, v]) => `${k.replace(/_/g, " ")}: ${v !== null && typeof v === "object" ? JSON.stringify(v) : String(v)}`)
    .join(" · ");
}

export default function AuditScreen() {
  const [area, setArea] = useState<AuditTab>("all");
  const [q, setQ] = useState("");
  const [search, setSearch] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);
  const [exporting, setExporting] = useState(false);
  const [exportNote, setExportNote] = useState<{ ok: boolean; text: string } | null>(null);

  // Search after a pause in typing, not on every key.
  useEffect(() => {
    const t = setTimeout(() => {
      setSearch(q.trim());
      setPage(1);
    }, 350);
    return () => clearTimeout(t);
  }, [q]);

  const badRange = !!from && !!to && from > to;
  const filters = { area, search, from: badRange ? "" : from, to: badRange ? "" : to };
  const log = useAuditLog({ ...filters, page, perPage: PER_PAGE });
  const rows = log.data?.data ?? [];
  const counts = log.data?.counts;
  const areas = log.data?.areas ?? AREA_ORDER;
  const totalPages = log.data?.total_pages ?? 1;
  const filtered = !!search || !!from || !!to || area !== "all";
  const limited = !!log.data && log.data.areas.length < AREA_ORDER.length;

  const tabs: TabDef<AuditTab>[] = [
    { key: "all", label: "All", count: counts?.all },
    ...AREA_ORDER.filter((a) => areas.includes(a)).map((a) => ({ key: a as AuditTab, label: AREA[a].label, count: counts?.[a] })),
  ];

  async function exportCsv() {
    if (exporting) return;
    setExporting(true);
    setExportNote(null);
    try {
      const r = await downloadAuditCsv(filters);
      setExportNote({
        ok: true,
        text:
          r.total > r.rows
            ? `Downloaded the newest ${num(r.rows)} of ${num(r.total)} lines. Narrow the dates to get the rest.`
            : `Downloaded ${num(r.rows)} ${r.rows === 1 ? "line" : "lines"}.`,
      });
    } catch (err) {
      setExportNote({ ok: false, text: err instanceof Error ? err.message : "The download didn’t work." });
    } finally {
      setExporting(false);
    }
  }

  return (
    <>
      <PageHeader
        title="Audit log"
        sub="Every action an admin takes in this console. Kept permanently; lines can’t be edited or deleted."
        actions={
          <Btn loading={exporting} disabled={badRange || (!!log.data && log.data.total === 0)} onClick={exportCsv}>
            Download CSV
          </Btn>
        }
      />

      {limited ? <Notice>Money and settings actions are only shown to super admins.</Notice> : null}

      <div className="flex flex-wrap items-center gap-3">
        <FilterTabs<AuditTab>
          label="Area"
          tabs={tabs}
          value={area}
          onChange={(k) => {
            setArea(k);
            setPage(1);
          }}
        />
        <span className="flex-1" />
        <label className="flex items-center gap-2 text-[13px] font-semibold text-wha-ink-2">
          From
          <input
            type="date"
            value={from}
            max={to || undefined}
            onChange={(e) => {
              setFrom(e.target.value);
              setPage(1);
            }}
            className={dateCls}
          />
        </label>
        <label className="flex items-center gap-2 text-[13px] font-semibold text-wha-ink-2">
          To
          <input
            type="date"
            value={to}
            min={from || undefined}
            onChange={(e) => {
              setTo(e.target.value);
              setPage(1);
            }}
            className={dateCls}
          />
        </label>
        {from || to ? (
          <Btn
            size="sm"
            variant="ghost"
            onClick={() => {
              setFrom("");
              setTo("");
              setPage(1);
            }}>
            Clear dates
          </Btn>
        ) : null}
        <SearchField value={q} onChange={setQ} label="Search admin, record or action" />
      </div>

      {badRange ? (
        <p role="alert" className="m-0 text-[13px] font-semibold text-[#B42318]">
          The “To” date is before the “From” date, so the dates are being ignored.
        </p>
      ) : null}
      {exportNote ? (
        <p role={exportNote.ok ? "status" : "alert"} className={cn("m-0 text-[13px] font-semibold", exportNote.ok ? "text-[#1C7A45]" : "text-[#B42318]")}>
          {exportNote.text}
        </p>
      ) : null}

      <TableCard label="Audit log">
        {log.isPending ? (
          <LoadingState label="Loading the audit log" />
        ) : log.isError ? (
          <ErrorState onRetry={() => log.refetch()} what="the audit log" />
        ) : rows.length === 0 ? (
          <EmptyState>
            {filtered ? "No actions match this search." : "No admin actions have been recorded yet. Actions are recorded from when this log was added."}
          </EmptyState>
        ) : (
          <div className={cn("transition-opacity", log.isPlaceholderData && "opacity-60")} aria-busy={log.isPlaceholderData}>
            <Table>
              <THead>
                <Th first>When</Th>
                <Th>Admin</Th>
                <Th>Action</Th>
                <Th>On</Th>
                <Th>Details</Th>
              </THead>
              <tbody>
                {rows.map((e) => {
                  const w = when(e.created_at);
                  const details = detailsText(e.details);
                  return (
                    <Tr key={e.id}>
                      <Td first>
                        <span className="flex flex-col">
                          <span className="font-semibold text-wha-navy">{w.day}</span>
                          <span className="text-xs text-wha-muted">{w.time}</span>
                        </span>
                      </Td>
                      <Td>
                        <span className="flex flex-col">
                          <span className="max-w-[200px] truncate font-semibold text-wha-navy">
                            {e.admin.name || e.admin.email || "Admin"}
                          </span>
                          {e.admin.name && e.admin.email ? (
                            <span className="max-w-[200px] truncate text-xs text-wha-muted">{e.admin.email}</span>
                          ) : null}
                        </span>
                      </Td>
                      <Td>
                        <span className="flex flex-col gap-1">
                          <span className="max-w-[380px] whitespace-normal break-words font-medium text-wha-navy">{e.summary || e.action}</span>
                          <span className="flex items-center gap-2">
                            <Pill tone={AREA[e.area]?.tone ?? "grey"}>{AREA[e.area]?.label ?? e.area}</Pill>
                            <span className="font-mono text-xs text-wha-muted">{e.action}</span>
                          </span>
                        </span>
                      </Td>
                      <Td>
                        {e.target.label || e.target.id ? (
                          <span className="flex flex-col">
                            <span className="max-w-[220px] truncate font-medium text-wha-navy" title={e.target.label ?? undefined}>
                              {e.target.label || e.target.id}
                            </span>
                            <span className="max-w-[220px] truncate text-xs text-wha-muted" title={e.target.id ?? undefined}>
                              {[e.target.type, e.target.label ? e.target.id : null].filter(Boolean).join(" · ")}
                            </span>
                          </span>
                        ) : (
                          <span className="text-wha-muted">—</span>
                        )}
                      </Td>
                      <Td last>
                        {details ? (
                          <span className="block max-w-[280px] whitespace-normal break-words text-xs text-wha-ink-2">{details}</span>
                        ) : (
                          <span className="text-wha-muted">—</span>
                        )}
                      </Td>
                    </Tr>
                  );
                })}
              </tbody>
            </Table>
          </div>
        )}
        {log.data && log.data.total > 0 ? (
          <div className="flex flex-wrap items-center gap-3 border-t border-[#EDF0F6] px-5 py-3 text-[13px] text-wha-muted">
            <span className="flex-1">
              {num(log.data.total)} {log.data.total === 1 ? "action" : "actions"} · page {num(log.data.page)} of {num(totalPages)}
              {log.data.total > EXPORT_MAX_ROWS ? ` · a download holds the newest ${num(EXPORT_MAX_ROWS)}` : ""}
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
    </>
  );
}
