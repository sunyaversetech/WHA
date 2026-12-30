"use client";

// Notifications & campaigns (design: "campaigns"): marketing messages sent by
// an admin to people who chose to get offers and news, and a read-only list
// of the messages WHA sends by itself. Opens, clicks and bookings from a
// campaign are not tracked, quiet hours don't exist, and the automatic
// messages' wording can't be edited here yet: the page says so.

import { useState } from "react";
import { num } from "../console/format";
import {
  Btn,
  EmptyState,
  ErrorState,
  FilterTabs,
  KpiTile,
  LoadingState,
  Notice,
  PageHeader,
  Pill,
  SectionLabel,
  Table,
  TableCard,
  Td,
  Th,
  THead,
  Tr,
} from "../console/ui";
import { cn } from "@/lib/utils";
import CampaignDrawer from "./CampaignDrawer";
import { AUTOMATIC_MESSAGES } from "./automatic";
import { useCampaigns, type Campaign, type CampaignStatus } from "./api";
import { AUDIENCE_LABEL, CHANNEL_LABEL, STATUS, dateTime } from "./labels";

type View = "campaigns" | "automatic";
type StatusTab = CampaignStatus | "all";
const PER_PAGE = 25;

const STATUS_TABS: { key: StatusTab; label: string }[] = [
  { key: "all", label: "All" },
  { key: "draft", label: "Drafts" },
  { key: "scheduled", label: "Scheduled" },
  { key: "sending", label: "Sending" },
  { key: "sent", label: "Sent" },
  { key: "cancelled", label: "Cancelled" },
  { key: "failed", label: "Stopped" },
];

function whenOf(c: Campaign): string {
  if (c.status === "draft") return "Not sent";
  if (c.status === "scheduled") return `Scheduled for ${dateTime(c.scheduled_at)}`;
  if (c.status === "cancelled") return `Was set for ${dateTime(c.scheduled_at)}`;
  if (c.status === "sent") return dateTime(c.sent_at);
  return `Started ${dateTime(c.started_at ?? c.scheduled_at)}`;
}

function resultOf(c: Campaign): string {
  if (c.status === "draft" || c.status === "scheduled" || c.status === "cancelled") return "—";
  const parts: string[] = [];
  if (c.channels.includes("inbox_push")) parts.push(`${num(c.counts.inbox_sent)} notices · ${num(c.counts.push_sent)} pushes`);
  if (c.channels.includes("email")) parts.push(`${num(c.counts.emails_sent)} emails`);
  return parts.join(" · ");
}

export default function CampaignsAdmin() {
  const [view, setView] = useState<View>("campaigns");
  const [status, setStatus] = useState<StatusTab>("all");
  const [page, setPage] = useState(1);
  // The drawer: a campaign to open, or null for a new one. A new key each time, so the form starts clean.
  const [drawer, setDrawer] = useState<{ campaign: Campaign | null; key: number } | null>(null);

  const list = useCampaigns({ status: status === "all" ? "" : status, page, perPage: PER_PAGE });
  const summary = list.data?.summary;
  const counts = list.data?.counts;
  const rows = list.data?.data ?? [];
  const totalPages = list.data?.total_pages ?? 1;
  const tile = (v: number | undefined) => (v === undefined ? "…" : num(v));
  const openDrawer = (campaign: Campaign | null) => setDrawer((d) => ({ campaign, key: (d?.key ?? 0) + 1 }));

  return (
    <>
      <PageHeader
        title="Notifications & campaigns"
        sub="Messages to customers and businesses"
        actions={
          <Btn variant="primary" onClick={() => openDrawer(null)}>
            New campaign
          </Btn>
        }
      />

      {!list.isError ? (
        <div className="grid grid-cols-2 gap-3.5 xl:grid-cols-3">
          <KpiTile label="Push for offers turned on" value={tile(summary?.push_offers)} sub="Chose offers and news, with the app on a phone" />
          <KpiTile label="Email for offers turned on" value={tile(summary?.email_opt_in)} sub="Chose offers and news, with a confirmed email" />
          <KpiTile label="Unsubscribed" value={tile(summary?.unsubscribed)} sub="Used the unsubscribe link in an email" />
        </div>
      ) : null}

      <FilterTabs<View>
        label="Notifications views"
        tabs={[
          { key: "campaigns", label: "Campaigns", count: counts?.all },
          { key: "automatic", label: "Automatic messages" },
        ]}
        value={view}
        onChange={setView}
      />

      {view === "campaigns" ? (
        <>
          <Notice>
            A campaign only goes to people who chose to get offers and news, and never to deleted or blocked accounts. Every email
            has an unsubscribe link. Opens, clicks and bookings from a campaign are not tracked, and there are no quiet hours: a
            campaign goes out when you send or schedule it.
          </Notice>
          <FilterTabs<StatusTab>
            label="Campaign status"
            tabs={STATUS_TABS.map((t) => ({ ...t, count: counts?.[t.key] }))}
            value={status}
            onChange={(s) => {
              setStatus(s);
              setPage(1);
            }}
          />
          <TableCard label="Campaigns">
            {list.isPending ? (
              <LoadingState label="Loading campaigns" />
            ) : list.isError ? (
              <ErrorState onRetry={() => list.refetch()} what="the campaigns" />
            ) : rows.length === 0 ? (
              <EmptyState>{status === "all" ? "No campaigns yet." : "No campaigns with this status."}</EmptyState>
            ) : (
              <div className={cn("transition-opacity", list.isPlaceholderData && "opacity-60")} aria-busy={list.isPlaceholderData}>
                <Table>
                  <THead>
                    <Th first>Campaign</Th>
                    <Th>Channel</Th>
                    <Th>Audience</Th>
                    <Th>When</Th>
                    <Th>Result</Th>
                    <Th>Status</Th>
                    <Th />
                  </THead>
                  <tbody>
                    {rows.map((c) => (
                      <Tr key={c.id}>
                        <Td first>
                          <span className="flex flex-col">
                            <span className="max-w-[260px] truncate font-semibold text-wha-navy">{c.title}</span>
                            <span className="max-w-[260px] truncate text-xs text-wha-muted">{c.message_title}</span>
                          </span>
                        </Td>
                        <Td>{c.channels.map((ch) => CHANNEL_LABEL[ch]).join(", ")}</Td>
                        <Td>
                          {AUDIENCE_LABEL[c.audience]}
                          {c.city ? <span className="text-wha-muted"> · {c.city}</span> : null}
                        </Td>
                        <Td>{whenOf(c)}</Td>
                        <Td>{resultOf(c)}</Td>
                        <Td>
                          <Pill tone={STATUS[c.status].tone}>{STATUS[c.status].label}</Pill>
                        </Td>
                        <Td last right>
                          <Btn size="sm" onClick={() => openDrawer(c)}>
                            {c.status === "draft" ? "Edit" : "Open"}
                          </Btn>
                        </Td>
                      </Tr>
                    ))}
                  </tbody>
                </Table>
              </div>
            )}
            {list.data && list.data.total > 0 ? (
              <div className="flex flex-wrap items-center gap-3 border-t border-[#EDF0F6] px-5 py-3 text-[13px] text-wha-muted">
                <span className="flex-1">
                  {num(list.data.total)} {list.data.total === 1 ? "campaign" : "campaigns"} · page {num(list.data.page)} of {num(totalPages)}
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
      ) : (
        <>
          <Notice>
            These are the messages WHA sends by itself today. Their wording is fixed in the code and can’t be changed here yet. How
            many of each were sent is not recorded, so no counts are shown.
          </Notice>
          {AUTOMATIC_MESSAGES.map((g) => (
            <div key={g.to} className="flex flex-col gap-2.5">
              <SectionLabel>{g.to}</SectionLabel>
              <TableCard label={`Automatic messages to ${g.to.toLowerCase()}`}>
                <p className="m-0 px-5 pt-4 text-[13px] text-wha-muted">{g.note}</p>
                <Table>
                  <THead>
                    <Th first>Message</Th>
                    <Th>Sent</Th>
                    <Th>Channel</Th>
                    <Th>Push setting</Th>
                  </THead>
                  <tbody>
                    {g.items.map((m) => (
                      <Tr key={m.message}>
                        <Td first className="font-semibold">
                          <span className="block max-w-[300px] whitespace-normal">{m.message}</span>
                        </Td>
                        <Td>
                          <span className="block max-w-[320px] whitespace-normal text-wha-ink-2">{m.when}</span>
                        </Td>
                        <Td>{m.channels.join(", ")}</Td>
                        <Td last>{m.setting ?? "—"}</Td>
                      </Tr>
                    ))}
                  </tbody>
                </Table>
              </TableCard>
            </div>
          ))}
        </>
      )}

      {drawer ? <CampaignDrawer key={drawer.key} open onClose={() => setDrawer(null)} campaign={drawer.campaign} /> : null}
    </>
  );
}
