"use client";

// Console overview (design: "overview"). Every number here is counted from
// the existing admin lists (businesses, customers, events, deals, feed and
// notifications). Money numbers need a bookings/payments admin backend, so
// they are not shown.

import Link from "next/link";
import { useMemo, useState } from "react";
import { BadgeCheck, Bell, Hammer, Star, TriangleAlert } from "lucide-react";
import {
  useAdminBusinesses,
  useAdminDeals,
  useAdminEvents,
  useAdminNotifications,
  useAdminUsers,
  usePlacements,
} from "../console/api";
import { ago, businessCity, businessStatus, num, submittedAt } from "../console/format";
import { KpiTile, NeedsBackend, PageHeader, Panel, focusRing } from "../console/ui";
import { eventEnded } from "../Events/EventManagementTable";
import { dealState } from "../Deals/DealsTable";
import { placementState } from "../Featured/shared";
import { cn } from "@/lib/utils";

type Range = "7 days" | "30 days" | "12 months";
const DAY = 24 * 3600 * 1000;

function buckets(range: Range, now: number): { label: string; from: number; to: number }[] {
  const end = new Date(now);
  end.setHours(23, 59, 59, 999);
  if (range === "7 days") {
    return Array.from({ length: 7 }, (_, i) => {
      const to = end.getTime() - (6 - i) * DAY;
      return { label: new Date(to).toLocaleDateString("en-AU", { weekday: "short" }), from: to - DAY + 1, to };
    });
  }
  if (range === "30 days") {
    return Array.from({ length: 5 }, (_, i) => {
      const to = end.getTime() - (4 - i) * 7 * DAY;
      const from = to - 7 * DAY + 1;
      return { label: new Date(from).toLocaleDateString("en-AU", { day: "numeric", month: "short" }), from, to };
    });
  }
  return Array.from({ length: 12 }, (_, i) => {
    const d = new Date(end.getFullYear(), end.getMonth() - (11 - i), 1);
    const next = new Date(d.getFullYear(), d.getMonth() + 1, 1);
    return { label: d.toLocaleDateString("en-AU", { month: "short" }), from: d.getTime(), to: next.getTime() - 1 };
  });
}

export default function Overview() {
  const [now] = useState(() => Date.now());
  const [range, setRange] = useState<Range>("7 days");
  const [sel, setSel] = useState<number | null>(null);
  const businesses = useAdminBusinesses();
  const users = useAdminUsers();
  const events = useAdminEvents();
  const deals = useAdminDeals();
  const notifs = useAdminNotifications();
  const placements = usePlacements();

  const s = useMemo(() => {
    const st = (k: string) => businesses.list.filter((b) => businessStatus(b) === k);
    const waiting = st("in_review").sort((a, b) => +new Date(submittedAt(a) ?? 0) - +new Date(submittedAt(b) ?? 0));
    const live = st("live").filter((b) => !b.isblocked);
    const upcoming = events.list.filter((e) => !e.archived && !eventEnded(e));
    const placementIssues = (placements.data?.data ?? []).filter((p) => {
      const l = placementState(p, now).label;
      return l === "Item missing" || l === "Ended";
    }).length;

    const cityMap = new Map<string, { name: string; live: number; customers: number; events: number }>();
    const city = (raw?: string) => {
      const k = (raw ?? "").trim().toLowerCase();
      if (!k) return null;
      if (!cityMap.has(k)) cityMap.set(k, { name: businessCity({ city: raw }), live: 0, customers: 0, events: 0 });
      return cityMap.get(k)!;
    };
    for (const b of live) {
      const r = city(b.city_name || b.city);
      if (r) r.live += 1;
    }
    for (const u of users.list) {
      const r = city(u.city_name || u.city);
      if (r) r.customers += 1;
    }
    for (const e of upcoming) {
      const r = city(e.city);
      if (r) r.events += 1;
    }

    return {
      waiting,
      live,
      drafts: st("draft").length,
      rejected: st("rejected").length,
      blocked: businesses.list.filter((b) => b.isblocked).length,
      upcoming: upcoming.length,
      activeDeals: deals.list.filter((d) => dealState(d, now) === "active").length,
      placementIssues,
      cities: [...cityMap.values()].sort((a, b) => b.live + b.customers - (a.live + a.customers)).slice(0, 6),
    };
  }, [businesses.list, users.list, events.list, deals.list, placements.data, now]);

  const chart = useMemo(() => {
    const bs = buckets(range, now);
    const inB = (d: string | undefined, b: { from: number; to: number }) => {
      if (!d) return false;
      const t = new Date(d).getTime();
      return t >= b.from && t <= b.to;
    };
    const rows = bs.map((b) => ({
      label: b.label,
      customers: users.list.filter((u) => inB(u.createdAt, b)).length,
      businesses: businesses.list.filter((x) => inB(x.createdAt, b)).length,
    }));
    const max = Math.max(1, ...rows.map((r) => r.customers + r.businesses));
    const total = rows.reduce((a, r) => ({ c: a.c + r.customers, b: a.b + r.businesses }), { c: 0, b: 0 });
    return { rows, max, total };
  }, [range, now, users.list, businesses.list]);

  const loading = businesses.isPending || users.isPending || events.isPending || deals.isPending;
  const v = (n: number) => (loading ? "…" : num(n));
  const unread = notifs.data?.unread_count ?? 0;
  const selI = sel !== null && sel < chart.rows.length ? sel : chart.rows.length - 1;
  const selRow = chart.rows[selI];

  const attention = [
    {
      title: "Businesses waiting for verification",
      sub: s.waiting[0] ? `Oldest submitted ${ago(submittedAt(s.waiting[0]))}` : "Nothing waiting",
      n: s.waiting.length,
      href: "/super-admin/verification",
      icon: BadgeCheck,
      tone: "bg-[#FFF4E0] text-[#8A5200]",
    },
    {
      title: "Unread admin notifications",
      sub: "Open the bell in the top bar",
      n: unread,
      href: null,
      icon: Bell,
      tone: "bg-wha-ice-2 text-wha-blue-dark",
    },
    {
      title: "Featured cards that ended or lost their item",
      sub: "Remove or extend them",
      n: s.placementIssues,
      href: "/super-admin/featured",
      icon: Star,
      tone: "bg-wha-ice-2 text-wha-blue-dark",
    },
    {
      title: "Rejected businesses",
      sub: "They can fix the issue and apply again",
      n: s.rejected,
      href: "/super-admin/verification",
      icon: TriangleAlert,
      tone: "bg-[#F1F4F9] text-wha-navy",
    },
    {
      title: "Businesses still setting up",
      sub: "Draft, not submitted for review",
      n: s.drafts,
      href: "/super-admin/businesses",
      icon: Hammer,
      tone: "bg-[#F1F4F9] text-wha-navy",
    },
  ];

  return (
    <>
      <PageHeader title="Overview" sub="How WHA is doing across all cities" />

      <div className="grid grid-cols-2 gap-3.5 md:grid-cols-3 2xl:grid-cols-6">
        <KpiTile label="Live businesses" value={v(s.live.length)} sub={`${v(s.blocked)} blocked`} href="/super-admin/businesses" />
        <KpiTile
          label="Waiting for verification"
          value={v(s.waiting.length)}
          sub={s.waiting[0] ? `Oldest: ${ago(submittedAt(s.waiting[0])).replace(" ago", "")}` : "None waiting"}
          subTone={s.waiting.length ? "amber" : "muted"}
          href="/super-admin/verification"
        />
        <KpiTile label="Customers" value={v(users.list.length)} href="/super-admin/customers" />
        <KpiTile label="Upcoming events" value={v(s.upcoming)} href="/super-admin/events" />
        <KpiTile label="Active business deals" value={v(s.activeDeals)} href="/super-admin/promos" />
        <KpiTile label="Unread notifications" value={notifs.isPending ? "…" : num(unread)} />
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <Panel
          title="New sign-ups"
          aside={`${num(chart.total.c)} customers · ${num(chart.total.b)} businesses`}
          bodyClassName="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <div role="radiogroup" aria-label="Date range" className="flex gap-1 rounded-full border border-[#E8EDF5] bg-white p-1">
              {(["7 days", "30 days", "12 months"] as Range[]).map((r) => (
                <button
                  key={r}
                  type="button"
                  role="radio"
                  aria-checked={range === r}
                  onClick={() => {
                    setRange(r);
                    setSel(null);
                  }}
                  className={cn(
                    "h-8 rounded-full px-3.5 text-[13px] font-semibold",
                    range === r ? "bg-wha-navy text-white" : "text-wha-navy hover:bg-wha-ice-2",
                    focusRing,
                  )}>
                  {r}
                </button>
              ))}
            </div>
            <span className="flex items-center gap-3 text-xs text-wha-muted">
              <span className="flex items-center gap-1.5">
                <span aria-hidden="true" className="h-2.5 w-2.5 rounded-sm bg-wha-navy" /> Customers
              </span>
              <span className="flex items-center gap-1.5">
                <span aria-hidden="true" className="h-2.5 w-2.5 rounded-sm bg-wha-blue" /> Businesses
              </span>
            </span>
          </div>
          <div role="status" className="min-h-[18px] text-[13px] text-wha-ink-2">
            {selRow ? `${selRow.label}: ${selRow.customers} new customers, ${selRow.businesses} new businesses` : ""}
          </div>
          <div className="flex h-[200px] items-end gap-2.5 border-b border-[#E3E9F2]">
            {chart.rows.map((r, i) => {
              const total = r.customers + r.businesses;
              return (
                <button
                  key={r.label + i}
                  type="button"
                  onClick={() => setSel(i)}
                  aria-label={`${r.label}: ${r.customers} customers, ${r.businesses} businesses`}
                  aria-pressed={i === selI}
                  className={cn("flex h-full flex-1 flex-col justify-end rounded-t-md", focusRing)}>
                  <span
                    className={cn("flex w-full flex-col overflow-hidden rounded-t-md", i === selI ? "opacity-100" : "opacity-80")}
                    style={{ height: `${(total / chart.max) * 100}%`, minHeight: total ? 4 : 0 }}>
                    <span className="w-full bg-wha-blue" style={{ flex: r.businesses }} />
                    <span className="w-full bg-wha-navy" style={{ flex: r.customers }} />
                  </span>
                </button>
              );
            })}
          </div>
          <div className="-mt-1 flex gap-2.5">
            {chart.rows.map((r, i) => (
              <span key={r.label + i} className="flex-1 text-center text-xs text-wha-muted">
                {r.label}
              </span>
            ))}
          </div>
        </Panel>

        <Panel title="Needs attention" bodyClassName="flex flex-col gap-0.5">
          {attention.map((a) => {
            const Icon = a.icon;
            const inner = (
              <>
                <span aria-hidden="true" className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-full", a.tone)}>
                  <Icon size={17} />
                </span>
                <span className="flex flex-1 flex-col gap-0.5">
                  <span className="text-sm font-semibold">{a.title}</span>
                  <span className="text-xs text-wha-muted">{a.sub}</span>
                </span>
                <span className="font-display text-lg font-bold">{loading ? "…" : a.n}</span>
              </>
            );
            const cls = "-mx-2 flex items-center gap-3 rounded-[10px] px-2 py-2.5 text-left text-wha-navy";
            return a.href ? (
              <Link key={a.title} href={a.href} className={cn(cls, "hover:bg-[#F7F9FE]", focusRing)}>
                {inner}
              </Link>
            ) : (
              <div key={a.title} className={cls}>
                {inner}
              </div>
            );
          })}
        </Panel>
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <Panel title="Cities">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="text-left text-xs text-wha-muted">
                  <th scope="col" className="py-2 font-semibold">
                    City
                  </th>
                  <th scope="col" className="text-right font-semibold">
                    Live businesses
                  </th>
                  <th scope="col" className="text-right font-semibold">
                    Customers
                  </th>
                  <th scope="col" className="text-right font-semibold">
                    Upcoming events
                  </th>
                </tr>
              </thead>
              <tbody>
                {s.cities.map((c) => (
                  <tr key={c.name} className="border-t border-[#EDF0F6]">
                    <td className="py-[11px] font-semibold">{c.name}</td>
                    <td className="text-right">{num(c.live)}</td>
                    <td className="text-right">{num(c.customers)}</td>
                    <td className="text-right">{num(c.events)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!loading && s.cities.length === 0 ? <p className="m-0 py-6 text-center text-sm text-wha-muted">No cities yet.</p> : null}
          </div>
          <Link href="/super-admin/categories" className={cn("mt-3 inline-block rounded text-[13px] font-semibold text-wha-blue-dark hover:underline", focusRing)}>
            All cities and categories
          </Link>
        </Panel>

        <Panel title="Latest notifications" bodyClassName="flex flex-col">
          {(notifs.data?.data ?? []).slice(0, 5).map((n) => (
            <div key={n.id} className="flex items-start gap-2.5 border-t border-[#EDF0F6] py-2 first:border-t-0">
              <span
                aria-hidden="true"
                className="flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-full bg-wha-ice text-[11px] font-bold">
                <Bell size={14} />
              </span>
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                {n.href ? (
                  <Link href={n.href} className={cn("rounded text-sm font-semibold hover:underline", focusRing)}>
                    {n.title}
                  </Link>
                ) : (
                  <span className="text-sm font-semibold">{n.title}</span>
                )}
                <span className="truncate text-xs text-wha-muted">
                  {n.body} · {ago(n.created_at)}
                </span>
              </span>
            </div>
          ))}
          {!notifs.isPending && !(notifs.data?.data ?? []).length ? (
            <p className="m-0 py-6 text-center text-sm text-wha-muted">No notifications yet.</p>
          ) : null}
        </Panel>
      </div>

      <NeedsBackend>
        Gross bookings value, WHA revenue, bookings and tickets sold, active customers, open disputes, reported reviews, gross
        value by city and the admin activity feed are in the design but need a bookings/payments admin backend and an audit log.
      </NeedsBackend>
    </>
  );
}
