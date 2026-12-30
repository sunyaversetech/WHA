"use client";
// Clients (design: page "clients"): everyone who has booked, with segments,
// a few totals and a client drawer. Data: GET /api/clients and
// GET /api/clients/:id. Private notes: /api/clients/:id/notes.
import { useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { type ClientType, useGetClientDetail, useGetClients } from "@/services/client.service";
import { bookingStatus, dateTime, money, shortDate } from "./format";
import { useNow } from "./hooks";
import { toast } from "sonner";
import { useAddClientNote, useClientNotes, useDeleteClientNote } from "./api";
import {
  Avatar,
  Btn,
  BtnLink,
  Drawer,
  DrawerStats,
  KV,
  Notice,
  PageHeader,
  Pill,
  RowSkeleton,
  SearchBox,
  StatGrid,
  StatTile,
  SubHeading,
  TableCard,
  Tabs,
  td,
  th,
  theadRow,
  tr,
} from "./ui";

type Seg = "all" | "regular" | "new" | "lapsed";
const DAY = 86_400_000;

function segOf(c: ClientType, now: number): Exclude<Seg, "all"> {
  if ((c.bookings_count ?? 0) <= 1) return "new";
  if (c.last_booking_at && now - new Date(c.last_booking_at).getTime() > 60 * DAY) return "lapsed";
  return "regular";
}
const SEG_LABEL: Record<Exclude<Seg, "all">, [string, "green" | "blue" | "amber"]> = {
  regular: ["Regular", "green"],
  new: ["New", "blue"],
  lapsed: ["Lapsed", "amber"],
};

export default function ClientsPage() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const now = useNow(300_000);
  const { data, isLoading, error } = useGetClients();
  const [seg, setSeg] = useState<Seg>("all");
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<string | null>(null);
  const deepLinked = params.get("client");
  const openId = picked ?? deepLinked;

  const clients = useMemo(() => data?.data ?? [], [data]);
  const withSeg = useMemo(() => clients.map((c) => ({ c, seg: segOf(c, now) })), [clients, now]);
  const counts = { all: clients.length, regular: 0, new: 0, lapsed: 0 } as Record<Seg, number>;
  for (const x of withSeg) counts[x.seg]++;

  const needle = q.trim().toLowerCase();
  const rows = withSeg.filter(
    (x) =>
      (seg === "all" || x.seg === seg) &&
      (!needle || [x.c.name, x.c.email, x.c.phone ?? ""].some((v) => (v ?? "").toLowerCase().includes(needle))),
  );

  const newThisMonth = clients.filter((c) => c.first_booking_at && now - new Date(c.first_booking_at).getTime() <= 30 * DAY).length;
  const visits = clients.reduce((n, c) => n + (c.bookings_count ?? 0), 0);
  const repeat = clients.length ? Math.round((clients.filter((c) => c.bookings_count > 1).length / clients.length) * 100) : null;
  const paid = clients.reduce((n, c) => n + (c.total_spent ?? 0), 0);

  const close = () => {
    setPicked(null);
    if (deepLinked) {
      const sp = new URLSearchParams(params.toString());
      sp.delete("client");
      router.replace(sp.size ? `${pathname}?${sp}` : pathname, { scroll: false });
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title="Clients" sub="Everyone who has booked with you" />

      <StatGrid>
        <StatTile k="Clients" loading={isLoading} v={String(clients.length)} sub={`${newThisMonth} new in the last 30 days`} />
        <StatTile k="Came back" loading={isLoading} v={repeat == null ? "—" : `${repeat}%`} sub="Booked more than once" />
        <StatTile k="Paid online per booking" loading={isLoading} v={visits ? money(paid / visits) : "—"} sub="Average, paid through WHA" />
        <StatTile k="Not seen in 60+ days" loading={isLoading} v={String(counts.lapsed)} sub="Send them a deal" />
      </StatGrid>

      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 max-w-full">
          <Tabs
            label="Client type"
            value={seg}
            onSelect={setSeg}
            items={[
              { value: "all", label: "All", count: isLoading ? null : counts.all },
              { value: "regular", label: "Regulars", count: isLoading ? null : counts.regular },
              { value: "new", label: "New", count: isLoading ? null : counts.new },
              { value: "lapsed", label: "Not seen in 60+ days", count: isLoading ? null : counts.lapsed },
            ]}
          />
        </div>
        <span className="hidden flex-1 md:block" />
        <SearchBox label="Search name, email or phone" value={q} onChange={setQ} />
      </div>

      <TableCard
        label="Clients"
        empty={
          error
            ? `We couldn’t load clients. ${error.message}`
            : !isLoading && rows.length === 0
              ? needle
                ? `No results for “${q}”.`
                : clients.length
                  ? "No clients here."
                  : "No clients yet. People who book with you show up here."
              : undefined
        }>
        <thead>
          <tr className={theadRow}>
            <th className={th}>Client</th>
            <th className={th}>Phone</th>
            <th className={`${th} text-right`}>Bookings</th>
            <th className={`${th} text-right`}>Paid online</th>
            <th className={th}>Last booking</th>
            <th className={th}>Type</th>
            <th className={th}>
              <span className="sr-only">Open</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {isLoading ? (
            <RowSkeleton cols={7} />
          ) : (
            rows.map(({ c, seg: s }) => (
              <tr key={c.user_id} className={tr}>
                <td className={td}>
                  <span className="flex items-center gap-2.5">
                    <Avatar name={c.name} image={c.image} />
                    <span className="flex flex-col">
                      <span className="font-semibold text-wha-navy">{c.name}</span>
                      <span className="text-xs text-wha-muted">{c.email}</span>
                    </span>
                  </span>
                </td>
                <td className={td}>{c.phone || "—"}</td>
                <td className={`${td} text-right`}>{c.bookings_count}</td>
                <td className={`${td} text-right`}>{money(c.total_spent)}</td>
                <td className={td}>{shortDate(c.last_booking_at)}</td>
                <td className={td}>
                  <Pill tone={SEG_LABEL[s][1]}>{SEG_LABEL[s][0]}</Pill>
                </td>
                <td className={`${td} text-right`}>
                  <Btn size="sm" onClick={() => setPicked(c.user_id)} aria-label={`Open ${c.name}`}>
                    View
                  </Btn>
                </td>
              </tr>
            ))
          )}
        </tbody>
      </TableCard>

      {openId ? <ClientDrawer id={openId} summary={clients.find((c) => c.user_id === openId) ?? null} now={now} onClose={close} /> : null}
    </div>
  );
}

/** Notes only this business's owners and admins see; the client never does. */
function ClientNotes({ clientId }: { clientId: string }) {
  const { data: notes, isPending, error } = useClientNotes(clientId);
  const add = useAddClientNote(clientId);
  const remove = useDeleteClientNote(clientId);
  const [text, setText] = useState("");

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const value = text.trim();
    if (!value) return;
    add.mutate(value, {
      onSuccess: () => setText(""),
      onError: (err: Error) => toast.error(err.message),
    });
  };

  return (
    <div className="flex flex-col gap-2">
      <SubHeading>Private notes</SubHeading>
      <p className="m-0 text-xs text-wha-muted">Only owners and admins of your business see these. The client doesn’t.</p>
      <form onSubmit={submit} className="flex flex-col gap-2">
        <label htmlFor="client-note" className="sr-only">
          Add a private note
        </label>
        <textarea
          id="client-note"
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={1000}
          rows={2}
          placeholder="E.g. prefers afternoon appointments"
          className="w-full rounded-xl border-[1.5px] border-wha-line bg-white px-3.5 py-2.5 text-sm text-wha-navy outline-none focus:border-wha-blue"
        />
        <div>
          <Btn type="submit" size="sm" variant="primary" disabled={add.isPending || !text.trim()}>
            {add.isPending ? "Saving…" : "Add note"}
          </Btn>
        </div>
      </form>
      {error ? (
        <Notice tone="amber">{(error as Error).message || "We couldn’t load the notes."}</Notice>
      ) : isPending ? (
        <span className="h-12 animate-pulse rounded-xl bg-[#E2E9F5]" />
      ) : notes && notes.length > 0 ? (
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {notes.map((n) => (
            <li key={n.id} className="flex flex-col gap-1.5 rounded-xl border border-[#EDF0F6] px-3 py-2.5">
              <span className="whitespace-pre-wrap break-words text-sm text-wha-navy">{n.text}</span>
              <span className="flex items-center gap-3 text-xs text-wha-muted">
                <span className="flex-1">
                  {n.author_name} · {shortDate(n.created_at)}
                </span>
                <button
                  type="button"
                  disabled={remove.isPending}
                  onClick={() => remove.mutate(n.id, { onError: (err: Error) => toast.error(err.message) })}
                  aria-label="Delete this note"
                  className="border-0 bg-transparent p-0 text-xs font-semibold text-[#B42318] hover:underline disabled:opacity-60">
                  Delete
                </button>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="m-0 text-sm text-wha-muted">No notes yet.</p>
      )}
    </div>
  );
}

function ClientDrawer({ id, summary, now, onClose }: { id: string; summary: ClientType | null; now: number; onClose: () => void }) {
  const { data, isLoading, error } = useGetClientDetail(id);
  const client = data?.data?.client;
  const bookings = data?.data?.bookings ?? [];
  const name = client?.name ?? summary?.name ?? "Client";
  const s = summary ? segOf(summary, now) : null;
  const noShows = bookings.filter((b) => b.status === "no_show").length;
  const completed = bookings.filter((b) => b.status === "completed").length;
  const team = new Map<string, number>();
  for (const b of bookings) if (b.employee_id?.full_name) team.set(b.employee_id.full_name, (team.get(b.employee_id.full_name) ?? 0) + 1);
  const usual = [...team.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];

  return (
    <Drawer
      open
      onClose={onClose}
      title={name}
      avatar={<Avatar name={name} image={client?.image ?? summary?.image} size={52} />}
      pill={s ? <Pill tone={SEG_LABEL[s][1]}>{SEG_LABEL[s][0]}</Pill> : null}
      subs={[[client?.phone_number ?? summary?.phone, client?.email ?? summary?.email].filter(Boolean).join(" · ")]}
      footer={
        <>
          <Btn onClick={onClose}>Done</Btn>
          <BtnLink href="/dashboard/calendar" variant="primary">
            Book appointment
          </BtnLink>
        </>
      }>
      {error ? <Notice tone="amber">{error.message || "We couldn’t load this client."}</Notice> : null}
      <DrawerStats
        items={[
          { k: "Bookings", v: isLoading ? "…" : bookings.length || summary?.bookings_count || 0 },
          { k: "Completed", v: isLoading ? "…" : completed },
          { k: "No-shows", v: isLoading ? "…" : noShows },
          { k: "Paid online", v: money(summary?.total_spent ?? 0) },
        ]}
      />
      <div className="flex flex-col gap-2">
        <SubHeading>Contact</SubHeading>
        <KV k="Phone" v={client?.phone_number ?? summary?.phone ?? "—"} />
        <KV k="Email" v={client?.email ?? summary?.email ?? "—"} />
        <KV k="First booking" v={shortDate(summary?.first_booking_at)} />
        <KV k="Usually sees" v={usual ?? "—"} />
      </div>
      <div className="flex flex-col gap-2">
        <SubHeading>Bookings</SubHeading>
        {isLoading ? (
          <span className="h-24 animate-pulse rounded-xl bg-[#E2E9F5]" />
        ) : bookings.length === 0 ? (
          <p className="m-0 text-sm text-wha-muted">No bookings to show.</p>
        ) : (
          bookings.slice(0, 8).map((b) => {
            const [label] = bookingStatus(b.status);
            return (
              <Link
                key={b._id}
                href={`/dashboard/bookings?bookingId=${b._id}`}
                className="flex items-center gap-3 rounded-xl border border-[#EDF0F6] px-3 py-2.5 hover:bg-[#F7F9FE]">
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="text-sm font-semibold text-wha-navy">{b.service_id?.name ?? "Service"}</span>
                  <span className="text-xs text-wha-muted">
                    {dateTime(b.start_time)}
                    {b.employee_id?.full_name ? ` · ${b.employee_id.full_name}` : ""}
                  </span>
                </span>
                <span className="text-[13px] font-semibold text-wha-navy">{label}</span>
              </Link>
            );
          })
        )}
      </div>
      <ClientNotes clientId={id} />
      <p className="m-0 text-[13px] text-wha-muted">To message this client, open one of their bookings above.</p>
    </Drawer>
  );
}
