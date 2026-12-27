"use client";
import React, { useMemo, useState } from "react";
import { useAdminUsers } from "../console/api";
import { num } from "../console/format";
import type { AdminUser } from "../console/types";
import {
  ErrorState,
  FilterTabs,
  KpiTile,
  LoadingState,
  PageHeader,
  SearchField,
  TableCard,
} from "../console/ui";
import UserTable, { CustomerDrawer, userName } from "./UserTable";

type Tab = "all" | "active" | "blocked";

const TABS: { key: Tab; label: string; match: (u: AdminUser) => boolean }[] = [
  { key: "all", label: "All", match: () => true },
  { key: "active", label: "Active", match: (u) => !u.isblocked },
  { key: "blocked", label: "Blocked", match: (u) => !!u.isblocked },
];

const SuperAdminUser = () => {
  const { list, isPending, isError, refetch } = useAdminUsers();
  const [tab, setTab] = useState<Tab>("all");
  const [q, setQ] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [now] = useState(() => Date.now());

  const counts = useMemo(
    () => Object.fromEntries(TABS.map((t) => [t.key, list.filter(t.match).length])) as Record<Tab, number>,
    [list],
  );
  const stats = useMemo(() => {
    const monthAgo = now - 30 * 24 * 3600 * 1000;
    return {
      newThisMonth: list.filter((u) => u.createdAt && +new Date(u.createdAt) >= monthAgo).length,
      verified: list.filter((u) => !!u.emailVerified).length,
      marketing: list.filter((u) => !!u.marketing_opt_in).length,
    };
  }, [list, now]);

  const term = q.trim().toLowerCase();
  const match = TABS.find((t) => t.key === tab)!.match;
  const rows = list.filter(
    (u) =>
      match(u) &&
      (!term || [userName(u), u.email, u.phone_number, u.city, u.city_name].some((v) => v?.toLowerCase().includes(term))),
  );
  const open = list.find((u) => u._id === openId) ?? null;

  return (
    <>
      <PageHeader title="Customers" sub="Customer accounts on WHA" />

      {!isPending && !isError ? (
        <div className="grid grid-cols-2 gap-3.5 xl:grid-cols-4">
          <KpiTile label="Customers" value={num(list.length)} sub={`${num(counts.blocked)} blocked`} />
          <KpiTile label="Joined in the last 30 days" value={num(stats.newThisMonth)} />
          <KpiTile label="Email verified" value={num(stats.verified)} />
          <KpiTile label="Marketing emails" value={num(stats.marketing)} sub="Opted in" />
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        <FilterTabs
          label="Customer status"
          tabs={TABS.map((t) => ({ key: t.key, label: t.label, count: counts[t.key] }))}
          value={tab}
          onChange={setTab}
        />
        <span className="flex-1" />
        <SearchField value={q} onChange={setQ} label="Search name, email or phone" />
      </div>

      <TableCard label="Customers">
        {isPending ? (
          <LoadingState label="Loading customers" />
        ) : isError ? (
          <ErrorState onRetry={() => refetch()} what="customers" />
        ) : (
          <UserTable data={rows} onOpen={setOpenId} />
        )}
      </TableCard>

      <CustomerDrawer key={openId ?? "none"} user={open} onClose={() => setOpenId(null)} />
    </>
  );
};

export default SuperAdminUser;
