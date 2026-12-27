"use client";
import React, { useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useAdminBusinesses } from "../console/api";
import { businessStatus, num } from "../console/format";
import type { AdminBusiness } from "../console/types";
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
import BusinessTable, { BusinessDrawer } from "./BusinessDataTable";

type Tab = "all" | "live" | "in_review" | "draft" | "rejected" | "blocked" | "sponsored";

const TABS: { key: Tab; label: string; match: (b: AdminBusiness) => boolean }[] = [
  { key: "all", label: "All", match: () => true },
  { key: "live", label: "Live", match: (b) => businessStatus(b) === "live" && !b.isblocked },
  { key: "in_review", label: "In review", match: (b) => businessStatus(b) === "in_review" },
  { key: "draft", label: "Draft", match: (b) => businessStatus(b) === "draft" },
  { key: "rejected", label: "Rejected", match: (b) => businessStatus(b) === "rejected" },
  { key: "blocked", label: "Blocked", match: (b) => !!b.isblocked },
  { key: "sponsored", label: "Sponsored", match: (b) => !!b.isSponsor },
];

function BusinessesScreen({ initialQ }: { initialQ: string }) {
  const { list, isPending, isError, refetch } = useAdminBusinesses();
  const [tab, setTab] = useState<Tab>("all");
  const [q, setQ] = useState(initialQ);
  const [openId, setOpenId] = useState<string | null>(null);

  const counts = useMemo(
    () => Object.fromEntries(TABS.map((t) => [t.key, list.filter(t.match).length])) as Record<Tab, number>,
    [list],
  );
  const term = q.trim().toLowerCase();
  const match = TABS.find((t) => t.key === tab)!.match;
  const rows = list.filter(
    (b) =>
      match(b) &&
      (!term ||
        [b.business_name, b.name, b.email, b.phone_number, b.city, b.city_name, b.abn_number].some((v) =>
          v?.toLowerCase().includes(term),
        )),
  );
  const open = list.find((b) => b._id === openId) ?? null;

  return (
    <>
      <PageHeader
        title="Businesses"
        sub="Every business on WHA: status, verification and admin tools"
        actions={
          counts.in_review ? (
            <BtnLink href="/super-admin/verification" variant="primary">
              Review {counts.in_review} waiting
            </BtnLink>
          ) : null
        }
      />

      {!isPending && !isError ? (
        <div className="grid grid-cols-2 gap-3.5 xl:grid-cols-4">
          <KpiTile label="Live" value={num(counts.live)} sub="Verified and visible" />
          <KpiTile label="Waiting for verification" value={num(counts.in_review)} sub="In review" subTone="amber" href="/super-admin/verification" />
          <KpiTile label="Still setting up" value={num(counts.draft)} sub="Draft, not submitted" />
          <KpiTile label="Blocked" value={num(counts.blocked)} sub={`${num(counts.sponsored)} sponsored`} />
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        <FilterTabs
          label="Business status"
          tabs={TABS.map((t) => ({ key: t.key, label: t.label, count: counts[t.key] }))}
          value={tab}
          onChange={setTab}
        />
        <span className="flex-1" />
        <SearchField value={q} onChange={setQ} label="Search name, owner, email or ABN" />
      </div>

      <TableCard label="Businesses">
        {isPending ? (
          <LoadingState label="Loading businesses" />
        ) : isError ? (
          <ErrorState onRetry={() => refetch()} what="businesses" />
        ) : (
          <BusinessTable data={rows} onOpen={setOpenId} />
        )}
      </TableCard>

      <BusinessDrawer key={openId ?? "none"} business={open} onClose={() => setOpenId(null)} />
    </>
  );
}

// ?q= comes from the top-bar search; a new search starts the screen afresh.
const SuperAdminBusiness = () => {
  const q = useSearchParams().get("q") ?? "";
  return <BusinessesScreen key={q} initialQ={q} />;
};

export default SuperAdminBusiness;
