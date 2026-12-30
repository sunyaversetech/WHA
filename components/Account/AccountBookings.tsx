"use client";

// "Bookings & tickets": service bookings (/api/bookings/user) and event
// tickets / deal vouchers (/api/tickets) in one list, split into Upcoming
// and Past. Service bookings can be cancelled or moved; tickets open the
// existing ticket page with the QR codes (/activity/tickets/[id]).

import { useMemo, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useSession } from "next-auth/react";
import { toast } from "sonner";
import { CalendarDays, CalendarSync, Ticket as TicketIcon } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { useGetTickets } from "@/services/dashboard.service";
import {
  getTicketImage,
  getTicketTitle,
  getTicketVenue,
} from "@/components/Dashboard/Ticket/ticket-utils";
import { cn } from "@/lib/utils";
import { AccountPageTitle } from "./AccountShell";
import RescheduleDialog from "./RescheduleDialog";
import ConnectCalendar from "@/components/Calendar/ConnectCalendar";
import { accountKeys } from "./account-api";
import {
  ACTIVE_BOOKING_STATUSES,
  BOOKING_STATUS_LABEL,
  type BookingRecord,
  bookingRef,
  fmtMoney,
  fmtWhen,
  ticketCount,
  ticketEndsAt,
  ticketStartsAt,
  ticketWhen,
} from "./booking-types";

type Row = {
  key: string;
  kind: "service" | "event" | "deal";
  title: string;
  sub: string;
  img: string | null;
  meta: string;
  status: string;
  tone: "good" | "wait" | "muted";
  upcoming: boolean;
  sortAt: number;
  booking?: BookingRecord;
  ticketId?: string;
  bookAgainHref?: string;
};

async function fetchBookings(): Promise<BookingRecord[]> {
  const res = await fetch("/api/bookings/user", { credentials: "same-origin" });
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new Error(json?.error ?? "Couldn't load your bookings");
  return json?.data ?? [];
}

function bookingRow(b: BookingRecord, now: number): Row {
  const live = ACTIVE_BOOKING_STATUSES.includes(b.status);
  const start = new Date(b.start_time).getTime();
  const upcoming = live && start >= now;
  const statusLabel =
    !upcoming && live ? "Completed" : (BOOKING_STATUS_LABEL[b.status] ?? b.status);
  const service = b.service_id?.name ?? "Service";
  const money = fmtMoney(b.total_price, b.currency);
  return {
    key: `b-${b._id}`,
    kind: "service",
    title: b.employee_id?.name
      ? `${service} with ${b.employee_id.name.split(" ")[0]}`
      : service,
    sub: [b.business?.business_name, fmtWhen(b.start_time)]
      .filter(Boolean)
      .join(" · "),
    img: b.business?.image ?? null,
    meta: [bookingRef(b._id), money].filter(Boolean).join(" · "),
    status: statusLabel,
    tone: upcoming ? (b.status === "pending" ? "wait" : "good") : "muted",
    upcoming,
    sortAt: start,
    booking: b,
    bookAgainHref: b.business_id ? `/businesses/${b.business_id}` : undefined,
  };
}

function ticketRow(t: any, now: number): Row {
  const isEvent = !!t.event;
  const ends = ticketEndsAt(t);
  const dead = t.status === "refunded" || t.status === "cancelled";
  const upcoming = !dead && (ends ? ends.getTime() > now : true);
  const n = ticketCount(t);
  const baseTitle = getTicketTitle(t);
  const title = isEvent && n > 0
    ? `${baseTitle} · ${n} ${n === 1 ? "ticket" : "tickets"}`
    : baseTitle;
  const where = isEvent ? getTicketVenue(t) : null;
  const money =
    typeof t.totalAmount === "number"
      ? fmtMoney(t.totalAmount)
      : isEvent && !t.items
        ? "Free"
        : null;
  const status = dead
    ? t.status === "refunded"
      ? "Refunded"
      : "Cancelled"
    : upcoming
      ? isEvent
        ? "Tickets ready"
        : "Voucher ready"
      : t.status === "verified"
        ? "Used"
        : "Ended";
  return {
    key: `t-${t._id}`,
    kind: isEvent ? "event" : "deal",
    title,
    sub: [where, ticketWhen(t)].filter(Boolean).join(" · "),
    img: getTicketImage(t),
    meta: [t.invoiceNumber, money].filter(Boolean).join(" · "),
    status,
    tone: dead ? "muted" : upcoming ? "good" : "muted",
    upcoming,
    sortAt: ticketStartsAt(t)?.getTime() ?? 0,
    ticketId: String(t._id),
  };
}

const TONE: Record<Row["tone"], string> = {
  good: "text-wha-green",
  wait: "text-wha-blue-dark",
  muted: "text-wha-muted",
};

function RowCard({
  row,
  onManage,
}: {
  row: Row;
  onManage: (b: BookingRecord) => void;
}) {
  const canManage =
    row.kind === "service" &&
    row.upcoming &&
    row.booking &&
    ACTIVE_BOOKING_STATUSES.includes(row.booking.status);

  return (
    <li className="flex flex-wrap items-center gap-4 rounded-3xl border border-wha-line bg-white p-4 sm:gap-[18px]">
      <span className="relative flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-[18px] bg-wha-ice sm:h-[104px] sm:w-[104px]">
        {row.img ? (
          <Image
            src={row.img}
            alt=""
            fill
            sizes="104px"
            className="object-cover"
          />
        ) : row.kind === "service" ? (
          <CalendarDays className="h-7 w-7 text-wha-blue" aria-hidden="true" />
        ) : (
          <TicketIcon className="h-7 w-7 text-wha-blue" aria-hidden="true" />
        )}
      </span>
      <span className="flex min-w-[180px] flex-1 flex-col gap-1">
        <span className="font-display text-lg leading-tight font-extrabold sm:text-xl">
          {row.title}
        </span>
        {row.sub && (
          <span className="text-sm text-wha-ink-2">{row.sub}</span>
        )}
        {row.meta && (
          <span className="font-label text-xs text-wha-muted">{row.meta}</span>
        )}
        <span className={cn("text-[13px] font-bold", TONE[row.tone])}>
          {row.status}
        </span>
      </span>
      <div className="flex w-full gap-2.5 sm:w-auto">
        {row.ticketId && (
          <Link
            href={`/activity/tickets/${row.ticketId}`}
            className="flex h-[46px] flex-1 items-center justify-center rounded-full bg-wha-navy px-5 font-bold text-white transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wha-blue focus-visible:ring-offset-2 sm:flex-none">
            {row.kind === "deal" ? "View voucher" : "View tickets"}
          </Link>
        )}
        {canManage && row.booking && (
          <button
            type="button"
            onClick={() => onManage(row.booking!)}
            className="h-[46px] flex-1 rounded-full bg-wha-navy px-5 font-bold text-white transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wha-blue focus-visible:ring-offset-2 sm:flex-none">
            Manage
          </button>
        )}
        {row.kind === "service" && !row.upcoming && row.bookAgainHref && (
          <Link
            href={row.bookAgainHref}
            className="flex h-[46px] flex-1 items-center justify-center rounded-full border-[1.5px] border-wha-navy bg-white px-5 font-bold text-wha-navy transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wha-blue focus-visible:ring-offset-2 sm:flex-none">
            Book again
          </Link>
        )}
      </div>
    </li>
  );
}

function ManageDialog({
  booking,
  onClose,
  onReschedule,
  onCancelled,
}: {
  booking: BookingRecord;
  onClose: () => void;
  onReschedule: () => void;
  onCancelled: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const service = booking.service_id?.name ?? "Service";
  const bizName = booking.business?.business_name ?? "the business";

  const cancel = async () => {
    setBusy(true);
    try {
      const res = await fetch(`/api/bookings/user/${booking._id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "cancel" }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error ?? "Couldn't cancel this booking");
      toast.success("Booking cancelled");
      onCancelled();
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="w-[calc(100%-32px)] max-w-[480px] gap-4 rounded-[30px] border-0 bg-white p-7 font-sans text-wha-navy shadow-[0_40px_100px_rgba(3,19,39,0.35)] sm:max-w-[480px]">
        <div className="flex flex-col gap-1 pr-8">
          <DialogTitle className="font-display text-2xl font-extrabold">
            {service}
          </DialogTitle>
          <DialogDescription className="text-sm text-wha-ink-2">
            {bizName} · {fmtWhen(booking.start_time)}
          </DialogDescription>
        </div>
        {!confirming ? (
          <>
            <p className="m-0 text-[15px] leading-relaxed text-wha-ink-2">
              Need a different time? Pick a new one and {bizName} is told
              straight away. If you cancel and paid online, any refund follows
              the business&apos;s cancellation policy.
            </p>
            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={() => setConfirming(true)}
                className="h-[52px] flex-1 rounded-full border-[1.5px] border-wha-navy bg-white px-4 text-[15px] font-bold text-wha-navy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wha-blue focus-visible:ring-offset-2">
                Cancel booking
              </button>
              <button
                type="button"
                onClick={onReschedule}
                disabled={!booking.service_id?._id}
                className="h-[52px] flex-1 rounded-full bg-wha-navy px-4 text-[15px] font-bold text-white disabled:cursor-not-allowed disabled:bg-wha-line disabled:text-wha-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wha-blue focus-visible:ring-offset-2">
                Change time
              </button>
            </div>
          </>
        ) : (
          <>
            <p className="m-0 text-[15px] leading-relaxed text-wha-ink-2">
              Cancel this booking? This can&apos;t be undone.
            </p>
            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={() => setConfirming(false)}
                className="h-[52px] flex-1 rounded-full border-[1.5px] border-wha-navy bg-white px-4 text-[15px] font-bold text-wha-navy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wha-blue focus-visible:ring-offset-2">
                Keep it
              </button>
              <button
                type="button"
                onClick={cancel}
                disabled={busy}
                className="h-[52px] flex-1 rounded-full bg-wha-navy px-4 text-[15px] font-bold text-white disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wha-blue focus-visible:ring-offset-2">
                {busy ? "Cancelling…" : "Yes, cancel"}
              </button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function ListSkeleton() {
  return (
    <ul className="flex flex-col gap-3.5" aria-busy="true" aria-label="Loading">
      {[0, 1, 2].map((i) => (
        <li
          key={i}
          className="h-[136px] animate-pulse rounded-3xl border border-wha-line bg-white"
        />
      ))}
    </ul>
  );
}

export default function AccountBookings({
  hideHeader = false,
}: {
  hideHeader?: boolean;
}) {
  const { status: sessionStatus } = useSession();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<"upcoming" | "past">("upcoming");
  const [manage, setManage] = useState<BookingRecord | null>(null);
  const [reschedule, setReschedule] = useState<BookingRecord | null>(null);
  const [connectOpen, setConnectOpen] = useState(false);
  // "now" is fixed per render pass of the list so filtering is stable.
  const [now] = useState(() => Date.now());

  const bookingsQ = useQuery({
    queryKey: accountKeys.bookings,
    queryFn: fetchBookings,
    enabled: sessionStatus === "authenticated",
  });
  const ticketsQ = useGetTickets();

  const rows = useMemo(() => {
    const out: Row[] = [];
    for (const b of bookingsQ.data ?? []) out.push(bookingRow(b, now));
    const tickets: any[] = Array.isArray(ticketsQ.data?.data)
      ? ticketsQ.data.data
      : [];
    for (const t of tickets) out.push(ticketRow(t, now));
    return out;
  }, [bookingsQ.data, ticketsQ.data, now]);

  const upcoming = rows
    .filter((r) => r.upcoming)
    .sort((a, b) => a.sortAt - b.sortAt);
  const past = rows
    .filter((r) => !r.upcoming)
    .sort((a, b) => b.sortAt - a.sortAt);
  const shown = tab === "upcoming" ? upcoming : past;

  const loading =
    sessionStatus === "loading" || bookingsQ.isLoading || ticketsQ.isLoading;
  const bookingsFailed = bookingsQ.isError;
  const ticketsFailed = ticketsQ.isError;

  const refreshBookings = () =>
    queryClient.invalidateQueries({ queryKey: accountKeys.bookings });

  return (
    <section
      className="flex flex-col gap-5"
      aria-labelledby={hideHeader ? undefined : "bookings-title"}
      aria-label={hideHeader ? "Bookings and tickets" : undefined}>
      {!hideHeader && (
        <AccountPageTitle id="bookings-title">
          Bookings &amp; tickets
        </AccountPageTitle>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <div role="radiogroup" aria-label="Show" className="flex flex-1 gap-2">
          {(["upcoming", "past"] as const).map((t) => {
            const on = tab === t;
            const count = t === "upcoming" ? upcoming.length : past.length;
            return (
              <button
                key={t}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => setTab(t)}
                className={cn(
                  "h-9 whitespace-nowrap rounded-full border-[1.5px] px-3.5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wha-blue focus-visible:ring-offset-2",
                  on
                    ? "border-wha-navy bg-wha-navy text-white"
                    : "border-wha-line bg-white text-wha-navy hover:border-wha-navy",
                )}>
                {t === "upcoming" ? "Upcoming" : "Past"}
                {!loading && (
                  <span className={cn("ml-1.5 font-normal", on ? "text-white/70" : "text-wha-muted")}>
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          onClick={() => setConnectOpen(true)}
          disabled={sessionStatus !== "authenticated"}
          className="flex h-9 items-center gap-1.5 whitespace-nowrap rounded-full border-[1.5px] border-wha-line bg-white px-3.5 text-sm font-semibold text-wha-navy transition-colors hover:border-wha-navy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wha-blue focus-visible:ring-offset-2 disabled:opacity-50">
          <CalendarSync size={16} aria-hidden="true" />
          Add to my calendar
        </button>
      </div>

      {connectOpen && (
        <ConnectCalendar
          endpoint="/api/mobile/v1/me/calendar-feed"
          what="Your bookings and event tickets"
          privacy="Anyone who has it can see where and when you have bookings."
          onClose={() => setConnectOpen(false)}
        />
      )}

      {(bookingsFailed || ticketsFailed) && (
        <div
          role="alert"
          className="flex flex-wrap items-center gap-3 rounded-2xl border border-wha-line bg-white px-4 py-3 text-sm text-wha-ink-2">
          <span className="flex-1">
            {bookingsFailed && ticketsFailed
              ? "We couldn't load your bookings or tickets."
              : bookingsFailed
                ? "We couldn't load your bookings. Your tickets are shown below."
                : "We couldn't load your tickets. Your bookings are shown below."}
          </span>
          <button
            type="button"
            onClick={() => {
              if (bookingsFailed) bookingsQ.refetch();
              if (ticketsFailed) ticketsQ.refetch();
            }}
            className="h-9 rounded-full border-[1.5px] border-wha-navy px-4 font-bold text-wha-navy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wha-blue">
            Try again
          </button>
        </div>
      )}

      {loading ? (
        <ListSkeleton />
      ) : shown.length === 0 ? (
        <div className="flex flex-col items-start gap-3 rounded-3xl border border-dashed border-wha-line-2 bg-white px-6 py-10">
          <p className="m-0 text-wha-muted">
            {tab === "upcoming"
              ? "Nothing coming up. Book something and it'll show here."
              : "Nothing here yet."}
          </p>
          {tab === "upcoming" && (
            <Link
              href="/"
              className="flex h-11 items-center rounded-full bg-wha-navy px-5 text-sm font-bold text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wha-blue focus-visible:ring-offset-2">
              Find something to do
            </Link>
          )}
        </div>
      ) : (
        <ul className="flex flex-col gap-3.5">
          {shown.map((row) => (
            <RowCard key={row.key} row={row} onManage={setManage} />
          ))}
        </ul>
      )}

      {manage && (
        <ManageDialog
          booking={manage}
          onClose={() => setManage(null)}
          onReschedule={() => {
            setReschedule(manage);
            setManage(null);
          }}
          onCancelled={() => {
            setManage(null);
            refreshBookings();
          }}
        />
      )}
      {reschedule && (
        <RescheduleDialog
          booking={reschedule}
          onClose={() => setReschedule(null)}
          onDone={() => {
            setReschedule(null);
            refreshBookings();
          }}
        />
      )}
    </section>
  );
}
