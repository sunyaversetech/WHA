"use client";
// Bookings (design: page "bookings"): every appointment in a table with
// Today / Upcoming / Past / Cancelled / Requests tabs and the booking drawer.
// The business bookings route returns up to 14 days at a time, so this shows
// the last 14 days and the next 14 days.
import { useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Plus } from "lucide-react";
import { type BizBooking, useBizBookings } from "./api";
import { BookingDrawer } from "./BookingDrawer";
import { addDays, bookingStatus, dayLabel, money, ymd } from "./format";
import { useNow } from "./hooks";
import {
  Avatar,
  Btn,
  BtnLink,
  PageHeader,
  Pill,
  RowSkeleton,
  SearchBox,
  StatGrid,
  StatTile,
  TableCard,
  Tabs,
  td,
  th,
  theadRow,
  tr,
} from "./ui";

type Tab = "today" | "upcoming" | "past" | "cancelled" | "requests";
const TABS: { value: Tab; label: string }[] = [
  { value: "today", label: "Today" },
  { value: "upcoming", label: "Upcoming" },
  { value: "past", label: "Past" },
  { value: "cancelled", label: "Cancelled" },
  { value: "requests", label: "Requests" },
];
const DEAD = ["cancelled", "refunded"];

export default function BookingsPage() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const now = useNow(60_000);
  const todayKey = ymd(new Date(now));
  const pastFrom = ymd(addDays(new Date(now), -14));

  const future = useBizBookings(todayKey, 14);
  const past = useBizBookings(pastFrom, 14);

  const initialTab = (params.get("tab") as Tab) || "today";
  const [tab, setTab] = useState<Tab>(TABS.some((t) => t.value === initialTab) ? initialTab : "today");
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<string | null>(null);
  const deepLinked = params.get("bookingId");
  const openId = picked ?? deepLinked;

  const all = useMemo(() => {
    const m = new Map<string, BizBooking>();
    for (const b of [...(past.data?.items ?? []), ...(future.data?.items ?? [])]) m.set(b.id, b);
    return [...m.values()];
  }, [past.data, future.data]);
  const requests = future.data?.requests ?? past.data?.requests ?? [];

  const groupOf = (b: BizBooking): Tab =>
    DEAD.includes(b.status) ? "cancelled" : b.date === todayKey ? "today" : b.date > todayKey ? "upcoming" : "past";

  const counts: Record<Tab, number> = { today: 0, upcoming: 0, past: 0, cancelled: 0, requests: requests.length };
  for (const b of all) counts[groupOf(b)]++;

  const needle = q.trim().toLowerCase();
  const hit = (b: BizBooking) =>
    !needle ||
    [b.customer.name, b.service.name, b.team_member?.name ?? "", b.ref, b.customer.phone ?? ""].some((v) => v.toLowerCase().includes(needle));

  const rows = (tab === "requests" ? requests : all.filter((b) => groupOf(b) === tab))
    .filter(hit)
    .sort((a, b) => (tab === "past" || tab === "cancelled" ? b.start_time.localeCompare(a.start_time) : a.start_time.localeCompare(b.start_time)));

  const loading = future.isPending || past.isPending;
  const error = (future.error ?? past.error) as Error | null;

  const todays = all.filter((b) => b.date === todayKey && !DEAD.includes(b.status));
  const next14 = (future.data?.items ?? []).filter((b) => !DEAD.includes(b.status)).length;
  const noShows = (past.data?.items ?? []).filter((b) => b.status === "no_show").length;
  const live = all.filter((b) => !DEAD.includes(b.status));
  const online = live.length ? Math.round((live.filter((b) => b.source === "online").length / live.length) * 100) : null;

  const close = () => {
    setPicked(null);
    if (deepLinked) {
      const sp = new URLSearchParams(params.toString());
      sp.delete("bookingId");
      router.replace(sp.size ? `${pathname}?${sp}` : pathname, { scroll: false });
    }
  };

  const selected = [...all, ...requests].find((b) => b.id === openId) ?? null;

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Bookings"
        sub="Every appointment, in the shop or booked on WHA"
        actions={
          <>
            <BtnLink href="/dashboard/reservations" variant="ghost" size="sm">
              Reservations
            </BtnLink>
            <BtnLink href="/dashboard/todayreservations" variant="ghost" size="sm">
              Today’s list
            </BtnLink>
          </>
        }
      />

      <StatGrid>
        <StatTile k="Today" loading={loading} v={`${todays.length} booking${todays.length === 1 ? "" : "s"}`} sub={`${todays.filter((b) => b.status === "completed").length} done`} />
        <StatTile k="Next 14 days" loading={loading} v={`${next14} booking${next14 === 1 ? "" : "s"}`} sub={`${requests.length} request${requests.length === 1 ? "" : "s"} waiting`} />
        <StatTile k="No-shows (14 days)" loading={loading} v={String(noShows)} sub={live.length ? `${Math.round((noShows / Math.max(1, (past.data?.items ?? []).length)) * 100)}% of bookings` : "—"} />
        <StatTile k="Booked online" loading={loading} v={online == null ? "—" : `${online}%`} sub="The rest by phone or walk-in" />
      </StatGrid>

      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 max-w-full">
          <Tabs label="Show bookings" value={tab} onSelect={setTab} items={TABS.map((t) => ({ ...t, count: loading ? null : counts[t.value] }))} />
        </div>
        <span className="hidden flex-1 md:block" />
        <SearchBox label="Search client or service" value={q} onChange={setQ} />
        <BtnLink href="/dashboard/calendar" variant="primary">
          <Plus size={16} strokeWidth={2.4} aria-hidden="true" />
          New booking
        </BtnLink>
      </div>

      {error ? (
        <TableCard label="Bookings" empty={`We couldn’t load bookings. ${error.message}`}>
          <tbody />
        </TableCard>
      ) : (
        <TableCard
          label="Bookings"
          empty={!loading && rows.length === 0 ? (needle ? `No results for “${q}”.` : tab === "requests" ? "No requests waiting." : "No bookings here.") : undefined}>
          <thead>
            <tr className={theadRow}>
              <th className={th}>When</th>
              <th className={th}>Client</th>
              <th className={th}>Service</th>
              <th className={th}>With</th>
              <th className={`${th} text-right`}>Price</th>
              <th className={th}>Status</th>
              <th className={th}>
                <span className="sr-only">Open</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <RowSkeleton cols={7} />
            ) : (
              rows.map((b) => {
                const [label, tone] = bookingStatus(b.status, b.is_request);
                return (
                  <tr key={b.id} className={tr}>
                    <td className={`${td} font-semibold text-wha-navy`}>
                      {dayLabel(b.date)} · {b.time_text}
                    </td>
                    <td className={td}>
                      <span className="flex items-center gap-2.5">
                        <Avatar name={b.customer.name} />
                        <span className="flex flex-col">
                          <span className="font-semibold text-wha-navy">{b.customer.name}</span>
                          <span className="text-xs text-wha-muted">{b.source === "online" ? "Booked on WHA" : b.source === "walk_in" ? "Walk-in" : b.source === "phone" ? "Phone" : b.source === "embed" ? "Your website" : b.source}</span>
                        </span>
                      </span>
                    </td>
                    <td className={td}>{b.service.name}</td>
                    <td className={td}>{b.team_member?.name ?? "—"}</td>
                    <td className={`${td} text-right`}>{money(b.price)}</td>
                    <td className={td}>
                      <Pill tone={tone}>{label}</Pill>
                    </td>
                    <td className={`${td} text-right`}>
                      <Btn size="sm" onClick={() => setPicked(b.id)} aria-label={`Open booking for ${b.customer.name}`}>
                        View
                      </Btn>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </TableCard>
      )}
      <p className="m-0 text-xs text-wha-muted">Showing the last 14 days and the next 14 days. Use the calendar for other dates.</p>

      <BookingDrawer bookingId={openId} initial={selected} onClose={close} />
    </div>
  );
}
