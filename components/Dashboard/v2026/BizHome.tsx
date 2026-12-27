"use client";
// Business home (design: page "home"): KPI tiles, today's bookings, the
// week's bookings chart and what needs attention. All figures are live.
import { useMemo, useState } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { ChevronRight } from "lucide-react";
import {
  type BizBooking,
  useBizBookings,
  useBizReviews,
  useBusinessDetail,
  useEarnings,
  useReport,
} from "./api";
import { BookingDrawer } from "./BookingDrawer";
import { bookingStatus, dayLabel, greeting, money, mondayOf, ymd } from "./format";
import { useNow } from "./hooks";
import { PageHeader, Pill, Section, StatGrid, StatTile } from "./ui";

export default function BizHome() {
  const { data: session } = useSession();
  const now = useNow(60_000);
  const today = useMemo(() => new Date(now), [now]);
  const todayKey = ymd(today);
  const weekFrom = ymd(mondayOf(today));

  const { data: biz } = useBusinessDetail();
  const privileged = biz ? biz.role !== "staff" : false;
  const week = useBizBookings(weekFrom, 7);
  const earnings = useEarnings(privileged);
  const views = useReport("Page", "7d", privileged);
  const reviews = useBizReviews();
  const [openId, setOpenId] = useState<string | null>(null);

  const items = week.data?.items ?? [];
  const todays = items.filter((b) => b.date === todayKey && !["cancelled", "refunded"].includes(b.status));
  const done = todays.filter((b) => b.status === "completed").length;
  const inChair = todays.filter((b) => b.status === "arrived").length;
  const requests = week.data?.requests ?? [];
  const needReply = (reviews.data ?? []).filter((r) => !r.replies?.length).length;
  const noShows = todays.filter((b) => b.status === "no_show");
  const viewsKpi = views.data?.kpis.find((k) => k.label === "Page views");
  const days = week.data?.days ?? [];
  const max = Math.max(1, ...days.map((d) => d.booked));
  const selected: BizBooking | null = [...items, ...requests].find((b) => b.id === openId) ?? null;

  const first = (session?.user?.name ?? "").split(" ")[0];
  const attention: { t: string; sub: string; href: string }[] = [];
  if (requests.length)
    attention.push({
      t: `${requests.length} booking request${requests.length === 1 ? "" : "s"} waiting`,
      sub: "Accept or decline so the client can plan",
      href: "/dashboard/bookings?tab=requests",
    });
  if (needReply)
    attention.push({
      t: `${needReply} review${needReply === 1 ? " needs" : "s need"} a reply`,
      sub: "Replies help you rank higher on WHA",
      href: "/dashboard/reviews",
    });
  for (const b of noShows.slice(0, 2))
    attention.push({ t: `${b.customer.name} didn’t turn up at ${b.time_text}`, sub: "Marked as a no-show", href: `/dashboard/bookings?bookingId=${b.id}` });
  if (privileged && earnings.data && !earnings.data.payouts_set_up)
    attention.push({ t: "Payouts aren’t set up yet", sub: "Connect a bank account to get paid for online bookings", href: "/dashboard/payouts" });

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title={`${greeting(today)}${first ? `, ${first}` : ""}`}
        sub={today.toLocaleDateString("en-AU", { weekday: "long", day: "numeric", month: "long" })}
      />

      <StatGrid>
        <StatTile
          k="Today"
          href="/dashboard/calendar"
          loading={week.isPending}
          v={`${todays.length} booking${todays.length === 1 ? "" : "s"}`}
          sub={`${done} done · ${inChair} checked in`}
        />
        <StatTile
          k="This week"
          href="/dashboard/payouts"
          loading={privileged && earnings.isPending}
          v={privileged ? (earnings.data ? money(earnings.data.week.total, true) : "—") : "—"}
          sub={
            !privileged
              ? "Owners and admins only"
              : earnings.data
                ? `Paid in the app · next payout ${dayLabel(earnings.data.next_payout.date)}`
                : earnings.isError
                  ? "Couldn’t load earnings"
                  : "Paid in the app"
          }
        />
        <StatTile
          k="Rating"
          href="/dashboard/reviews"
          loading={!biz}
          v={biz?.rating_avg ? `★ ${biz.rating_avg.toFixed(1)}` : "—"}
          sub={`${biz?.review_count ?? 0} review${biz?.review_count === 1 ? "" : "s"}${needReply ? ` · ${needReply} need a reply` : ""}`}
        />
        <StatTile
          k="Page views"
          href="/dashboard/reports"
          loading={privileged && views.isPending}
          v={viewsKpi ? viewsKpi.text : "—"}
          sub={
            viewsKpi
              ? `${viewsKpi.delta_pct == null ? "" : `${viewsKpi.up ? "▲" : "▼"} ${Math.abs(viewsKpi.delta_pct)}% vs last week · `}last 7 days`
              : privileged
                ? "Last 7 days"
                : "Owners and admins only"
          }
        />
      </StatGrid>

      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <Section title="Today" action={<Link href="/dashboard/calendar" className="text-sm font-semibold text-wha-blue-dark hover:underline">Open calendar</Link>}>
          {week.isPending ? (
            <div className="flex flex-col gap-2" aria-busy="true">
              {[0, 1, 2, 3].map((i) => (
                <span key={i} className="h-12 animate-pulse rounded-xl bg-[#E2E9F5]" />
              ))}
            </div>
          ) : week.isError ? (
            <p className="m-0 py-6 text-sm text-wha-muted">We couldn’t load today’s bookings. {(week.error as Error).message}</p>
          ) : todays.length === 0 ? (
            <p className="m-0 py-6 text-sm text-wha-muted">No bookings today.</p>
          ) : (
            <ul className="m-0 flex list-none flex-col gap-1 p-0">
              {todays.map((b) => {
                const [label, tone] = bookingStatus(b.status, b.is_request);
                return (
                  <li key={b.id}>
                    <button
                      type="button"
                      onClick={() => setOpenId(b.id)}
                      className="-mx-2 flex w-[calc(100%+16px)] items-center gap-3.5 rounded-[10px] px-2 py-2.5 text-left text-wha-navy hover:bg-[#F7F9FE] focus-visible:outline-2 focus-visible:outline-wha-blue">
                      <span className="w-[70px] shrink-0 font-bold">{b.time_text}</span>
                      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <span className="truncate font-semibold">{b.customer.name}</span>
                        <span className="truncate text-xs text-wha-muted">
                          {b.service.name}
                          {b.team_member ? ` · ${b.team_member.name.split(" ")[0]}` : ""}
                        </span>
                      </span>
                      <Pill tone={tone}>{label}</Pill>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </Section>

        <div className="flex flex-col gap-5">
          <Section title="Bookings this week">
            {week.isPending ? (
              <span className="block h-[160px] animate-pulse rounded-xl bg-[#E2E9F5]" />
            ) : (
              <>
                <div className="flex h-[140px] items-end gap-2.5 border-b border-wha-line">
                  {days.map((d) => (
                    <span
                      key={d.date}
                      role="img"
                      aria-label={`${dayLabel(d.date, { weekday: "long" })}: ${d.booked} booking${d.booked === 1 ? "" : "s"}`}
                      title={`${d.booked} bookings`}
                      className="flex h-full flex-1 items-end">
                      <span
                        className={`block w-full origin-bottom rounded-t-md ${d.date === todayKey ? "bg-wha-navy" : "bg-[#9DB6E3]"}`}
                        style={{ height: `${Math.max(d.booked ? 4 : 1, Math.round((d.booked / max) * 100))}%` }}
                      />
                    </span>
                  ))}
                </div>
                <div className="mt-1.5 flex gap-2.5" aria-hidden="true">
                  {days.map((d) => (
                    <span key={d.date} className="flex-1 text-center text-xs text-wha-muted">
                      {dayLabel(d.date, { weekday: "short" })} · {d.booked}
                    </span>
                  ))}
                </div>
              </>
            )}
          </Section>

          <Section title="Needs attention">
            {attention.length === 0 ? (
              <p className="m-0 py-2 text-sm text-wha-muted">You’re all caught up.</p>
            ) : (
              <ul className="m-0 flex list-none flex-col gap-1 p-0">
                {attention.map((a) => (
                  <li key={a.t}>
                    <Link
                      href={a.href}
                      className="-mx-2 flex items-center gap-3 rounded-[10px] px-2 py-2.5 text-wha-navy hover:bg-[#F7F9FE] focus-visible:outline-2 focus-visible:outline-wha-blue">
                      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <span className="font-semibold">{a.t}</span>
                        <span className="text-xs text-wha-muted">{a.sub}</span>
                      </span>
                      <ChevronRight size={16} aria-hidden="true" className="text-wha-muted" />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </div>
      </div>

      <BookingDrawer bookingId={openId} initial={selected} onClose={() => setOpenId(null)} />
    </div>
  );
}
