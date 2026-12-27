"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { toast } from "sonner";
import {
  type BizBooking,
  type BookingAction,
  useBizBooking,
  useBookingAction,
} from "./api";
import { bookingStatus, dayLabel, initials, money } from "./format";
import {
  Btn,
  BtnLink,
  ChipChoice,
  Drawer,
  DrawerStats,
  KV,
  ModeBox,
  Notice,
  Pill,
  SubHeading,
  TextArea,
} from "./ui";

type Mode = null | "cancel" | "decline" | "message";

const CANCEL_REASONS = ["Client asked", "Team member unavailable", "We're closed"] as const;
const DECLINE_REASONS = ["That time is taken", "Team member unavailable", "We're closed then"] as const;

const H = 3_600_000;

/**
 * One booking, with what the business can do to it. Works from a list item
 * straight away and fills in client history from GET .../bookings/:id.
 */
export function BookingDrawer(props: { bookingId: string | null; initial?: BizBooking | null; onClose: () => void }) {
  if (!props.bookingId) return null;
  // A new booking starts with fresh drawer state.
  return <BookingDrawerInner key={props.bookingId} {...props} bookingId={props.bookingId} />;
}

/** The current time, refreshed every 30 seconds. */
function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  return now;
}

function BookingDrawerInner({
  bookingId,
  initial,
  onClose,
}: {
  bookingId: string;
  initial?: BizBooking | null;
  onClose: () => void;
}) {
  const now = useNow();
  const detail = useBizBooking(bookingId);
  const act = useBookingAction();
  const [mode, setMode] = useState<Mode>(null);
  const [reason, setReason] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [banner, setBanner] = useState<{ text: string; tone: "green" | "amber" | "blue" | "red" } | null>(null);

  const b = detail.data?.booking ?? (initial && initial.id === bookingId ? initial : null);
  const client = detail.data?.client;

  const run = (action: BookingAction, okText: string, body?: Record<string, unknown>, tone: "green" | "blue" | "amber" = "green") => {
    if (!b) return;
    act.mutate(
      { bookingId: b.id, action, body },
      {
        onSuccess: () => {
          setBanner({ text: okText, tone });
          setMode(null);
          setReason(null);
          setText("");
          detail.refetch();
        },
        onError: (e: Error) => {
          setBanner({ text: e.message, tone: "red" });
          toast.error(e.message);
        },
      },
    );
  };

  if (!b) {
    return (
      <Drawer open onClose={onClose} title={detail.isError ? "Booking not found" : "Loading booking…"}>
        {detail.isError ? (
          <Notice tone="amber">{(detail.error as Error)?.message || "We couldn't open this booking."}</Notice>
        ) : (
          <div className="flex flex-col gap-3" aria-busy="true">
            <span className="h-16 animate-pulse rounded-xl bg-[#E2E9F5]" />
            <span className="h-40 animate-pulse rounded-xl bg-[#E2E9F5]" />
          </div>
        )}
      </Drawer>
    );
  }

  const [label, tone] = bookingStatus(b.status, b.is_request);
  const first = b.customer.name.split(" ")[0];
  const start = new Date(b.start_time).getTime();
  const live = ["confirmed", "rescheduled"].includes(b.status);
  const started = start <= now;
  const canCheckIn = live && start - now <= 3 * H;
  const canFinish = (live || b.status === "arrived") && started;
  const isRequest = b.status === "pending" && b.is_request;
  const busy = act.isPending;

  const footer = (() => {
    if (mode === "cancel")
      return (
        <>
          <Btn onClick={() => setMode(null)}>Back</Btn>
          <Btn variant="primary" disabled={!reason || busy} onClick={() => run("cancel", `Cancelled. ${first} has been told.`, { reason }, "blue")}>
            {busy ? "Cancelling…" : "Cancel booking"}
          </Btn>
        </>
      );
    if (mode === "decline")
      return (
        <>
          <Btn onClick={() => setMode(null)}>Back</Btn>
          <Btn variant="primary" disabled={!reason || busy} onClick={() => run("decline", `Declined. ${first} has been told.`, { reason }, "blue")}>
            {busy ? "Declining…" : "Decline request"}
          </Btn>
        </>
      );
    if (mode === "message")
      return (
        <>
          <Btn onClick={() => setMode(null)}>Back</Btn>
          <Btn variant="primary" disabled={!text.trim() || busy} onClick={() => run("message", `Message sent to ${first}.`, { text: text.trim() })}>
            {busy ? "Sending…" : "Send"}
          </Btn>
        </>
      );
    if (isRequest)
      return (
        <>
          <Btn onClick={() => setMode("decline")} disabled={busy}>
            Decline
          </Btn>
          <Btn variant="primary" disabled={busy} onClick={() => run("accept", `Accepted. ${first} has been told.`)}>
            {busy ? "Accepting…" : "Accept request"}
          </Btn>
        </>
      );
    if (live)
      return (
        <>
          <Btn onClick={() => setMode("cancel")} disabled={busy}>
            Cancel
          </Btn>
          <BtnLink href="/dashboard/calendar">Reschedule</BtnLink>
          {canFinish ? (
            <Btn variant="primary" disabled={busy} onClick={() => run("complete", "Completed.")}>
              Complete
            </Btn>
          ) : canCheckIn ? (
            <Btn variant="primary" disabled={busy} onClick={() => run("check-in", `${first} is checked in.`)}>
              Check in
            </Btn>
          ) : (
            <Btn variant="primary" onClick={onClose}>
              Done
            </Btn>
          )}
        </>
      );
    if (b.status === "arrived")
      return (
        <>
          <Btn onClick={onClose}>Done</Btn>
          <Btn variant="primary" disabled={busy || !started} onClick={() => run("complete", "Completed.")}>
            Complete
          </Btn>
        </>
      );
    return (
      <Btn variant="primary" onClick={onClose}>
        Done
      </Btn>
    );
  })();

  const paid = b.payment.paid_in_app > 0;

  return (
    <Drawer
      open
      onClose={onClose}
      title={b.service.name}
      avatar={
        <span aria-hidden="true" className="flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-full bg-wha-ice font-display text-[17px] font-bold text-wha-navy">
          {initials(b.customer.name)}
        </span>
      }
      pill={<Pill tone={tone}>{label}</Pill>}
      subs={[
        `${dayLabel(b.date)} · ${b.time_text} · ${b.len_text}${b.team_member ? ` · with ${b.team_member.name}` : ""}`,
        `${b.customer.name} · ${b.source === "online" ? "Booked on WHA" : b.source === "walk_in" ? "Walk-in" : b.source === "phone" ? "Phone booking" : b.source} · ${b.ref}`,
      ]}
      footer={footer}>
      {banner ? <Notice tone={banner.tone}>{banner.text}</Notice> : null}

      {mode === "cancel" ? (
        <ModeBox title="Cancel this booking?" hint="The client gets a message. If they paid in the app, your cancellation policy decides the refund.">
          <ChipChoice label="Reason" options={CANCEL_REASONS.map((r) => ({ value: r, label: r }))} value={reason} onChange={setReason} />
        </ModeBox>
      ) : null}
      {mode === "decline" ? (
        <ModeBox title="Decline this request?" hint="The client is told and any card hold is released.">
          <ChipChoice label="Reason" options={DECLINE_REASONS.map((r) => ({ value: r, label: r }))} value={reason} onChange={setReason} />
        </ModeBox>
      ) : null}
      {mode === "message" ? (
        <ModeBox title={`Message ${first}`} hint="Sent in the WHA app. Up to 300 characters.">
          <TextArea label="Write a message" maxLength={300} value={text} onChange={(e) => setText(e.target.value)} />
        </ModeBox>
      ) : null}

      {b.proposal ? (
        <Notice tone="amber">
          New time offered: {dayLabel(b.proposal.date)} · {b.proposal.time_text}. Waiting for {first} to accept.
        </Notice>
      ) : null}

      <DrawerStats
        items={[
          { k: "Price", v: money(b.price) },
          { k: "Length", v: b.len_text },
          { k: "Payment", v: paid ? "Paid online" : "Pay in store" },
          { k: "Visits", v: client ? client.visits : "…" },
        ]}
      />

      <div className="flex flex-col gap-2">
        <SubHeading>Client</SubHeading>
        <KV k="Phone" v={b.customer.phone ?? "—"} />
        <KV k="WHA account" v={b.customer.has_account ? "Yes" : "No"} />
        <KV k="No-shows" v={client ? client.no_shows : "…"} />
        <KV k="Notes" v={b.note || "None"} />
        {b.payment.deal ? <KV k="Deal" v={`${b.payment.deal.code} · ${money(b.payment.deal.discount)} off`} /> : null}
        {b.cancellation ? (
          <KV k="Cancelled by" v={`${b.cancellation.by === "business" ? "You" : "Client"}${b.cancellation.reason ? ` · ${b.cancellation.reason}` : ""}`} />
        ) : null}
      </div>

      {client && client.history.length > 0 ? (
        <div className="flex flex-col gap-2">
          <SubHeading>Earlier visits</SubHeading>
          {client.history.map((h) => {
            const [hl] = bookingStatus(h.status);
            return (
              <div key={h.id} className="flex items-center gap-3 rounded-xl border border-[#EDF0F6] px-3 py-2.5">
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="text-sm font-semibold text-wha-navy">{h.service_name}</span>
                  <span className="text-xs text-wha-muted">{dayLabel(h.date)}</span>
                </span>
                <span className="text-[13px] font-semibold text-wha-navy">{hl}</span>
              </div>
            );
          })}
        </div>
      ) : null}

      {!mode ? (
        <div className="flex flex-col gap-2">
          <SubHeading>Tools</SubHeading>
          {b.customer.has_account ? (
            <ToolButton main={`Message ${first}`} sub="In-app message" onClick={() => setMode("message")} />
          ) : null}
          {b.customer.id ? <ToolLink main="Open client" sub="History, spend and contact" href={`/dashboard/clients?client=${b.customer.id}`} /> : null}
          {live && started ? (
            <ToolButton main="Check in" sub="They've arrived late" onClick={() => run("check-in", `${first} is checked in.`)} />
          ) : null}
          {live && started ? (
            <ToolButton main="Mark as no-show" sub="They didn't turn up" onClick={() => run("no-show", "Marked as no-show. Your no-show rule applies.", undefined, "amber")} />
          ) : null}
          {b.status === "arrived" ? (
            <ToolButton main="Mark as no-show" sub="Checked in by mistake" onClick={() => run("no-show", "Marked as no-show.", undefined, "amber")} />
          ) : null}
          <ToolLink main="Open in calendar" sub="See the day around this booking" href="/dashboard/calendar" />
        </div>
      ) : null}
    </Drawer>
  );
}

function ToolButton({ main, sub, onClick }: { main: string; sub: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex items-center gap-3 rounded-xl border border-[#EDF0F6] bg-white p-3 text-left text-wha-navy hover:bg-[#F7F9FE] focus-visible:outline-2 focus-visible:outline-wha-blue">
      <span className="flex flex-1 flex-col gap-0.5">
        <span className="text-sm font-semibold">{main}</span>
        <span className="text-xs text-wha-muted">{sub}</span>
      </span>
      <ChevronRight size={16} aria-hidden="true" className="text-wha-muted" />
    </button>
  );
}

function ToolLink({ main, sub, href }: { main: string; sub: string; href: string }) {
  return (
    <Link
      href={href}
      className="flex items-center gap-3 rounded-xl border border-[#EDF0F6] bg-white p-3 text-left text-wha-navy hover:bg-[#F7F9FE] focus-visible:outline-2 focus-visible:outline-wha-blue">
      <span className="flex flex-1 flex-col gap-0.5">
        <span className="text-sm font-semibold">{main}</span>
        <span className="text-xs text-wha-muted">{sub}</span>
      </span>
      <ChevronRight size={16} aria-hidden="true" className="text-wha-muted" />
    </Link>
  );
}

