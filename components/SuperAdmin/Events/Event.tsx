"use client";
import React, { useMemo, useState } from "react";
import type { EventType } from "@/services/event.service";
import { useAdminEvents } from "../console/api";
import { num } from "../console/format";
import {
  BtnLink,
  ErrorState,
  FilterTabs,
  KpiTile,
  LoadingState,
  PageHeader,
  SearchField,
  TableCard,
} from "../console/ui";
import EventManagementTable, { eventEnded } from "./EventManagementTable";

type Tab = "upcoming" | "past" | "sponsored" | "archived" | "all";

const TABS: { key: Tab; label: string; match: (e: EventType) => boolean }[] = [
  { key: "upcoming", label: "Upcoming", match: (e) => !e.archived && !eventEnded(e) },
  { key: "past", label: "Ended", match: (e) => !e.archived && eventEnded(e) },
  { key: "sponsored", label: "Sponsored", match: (e) => !!e.isSponsor },
  { key: "archived", label: "Archived", match: (e) => !!e.archived },
  { key: "all", label: "All", match: () => true },
];

const SuperAdminEvent = () => {
  const { list, isPending, isError, refetch } = useAdminEvents();
  const [tab, setTab] = useState<Tab>("upcoming");
  const [q, setQ] = useState("");

  const counts = useMemo(
    () => Object.fromEntries(TABS.map((t) => [t.key, list.filter(t.match).length])) as Record<Tab, number>,
    [list],
  );
  const term = q.trim().toLowerCase();
  const match = TABS.find((t) => t.key === tab)!.match;
  const rows = list.filter(
    (e) =>
      match(e) &&
      (!term ||
        [e.title, e.city, e.category, e.user?.business_name, e.host_name].some((v) => v?.toLowerCase().includes(term))),
  );
  const paid = list.filter((e) => !e.archived && !eventEnded(e) && e.price_category === "paid").length;

  return (
    <>
      <PageHeader
        title="Events"
        sub="Every event on WHA. Sponsor, check or remove listings."
        actions={<BtnLink href="/super-admin/featured">Featured & collections</BtnLink>}
      />

      {!isPending && !isError ? (
        <div className="grid grid-cols-2 gap-3.5 xl:grid-cols-4">
          <KpiTile label="Upcoming events" value={num(counts.upcoming)} />
          <KpiTile label="Selling tickets on WHA" value={num(paid)} sub="Upcoming, paid" />
          <KpiTile label="Sponsored" value={num(counts.sponsored)} />
          <KpiTile label="Ended" value={num(counts.past)} sub={`${num(counts.archived)} archived`} />
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        <FilterTabs
          label="Event status"
          tabs={TABS.map((t) => ({ key: t.key, label: t.label, count: counts[t.key] }))}
          value={tab}
          onChange={setTab}
        />
        <span className="flex-1" />
        <SearchField value={q} onChange={setQ} label="Search title, organiser or city" />
      </div>

      <TableCard label="Events">
        {isPending ? (
          <LoadingState label="Loading events" />
        ) : isError ? (
          <ErrorState onRetry={() => refetch()} what="events" />
        ) : (
          <EventManagementTable data={rows} />
        )}
      </TableCard>
    </>
  );
};

export default SuperAdminEvent;
