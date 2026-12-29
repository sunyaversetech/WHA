"use client";

// One support ticket: who it is from, the conversation, a reply box, and the
// assign / priority / status controls. Replies go to the person by email and,
// when they have an account, as a notification in the app.

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Drawer } from "../console/Drawer";
import { Btn, ChoiceChips, ErrorState, KV, LoadingState, Notice, Pill, SectionLabel, focusRing, inputCls } from "../console/ui";
import { cn } from "@/lib/utils";
import {
  TEXT_MAX,
  useReplyToTicket,
  useSupportAdmins,
  useTicket,
  useUpdateTicket,
  type ReplyResult,
  type TicketDetail,
  type TicketPriority,
  type TicketStatus,
} from "./api";
import { CATEGORY, RELATED, STATUS, dayTime } from "./labels";

const linkCls = cn("rounded font-semibold text-wha-blue-dark underline underline-offset-2 hover:text-wha-navy", focusRing);

function Conversation({ ticket }: { ticket: TicketDetail }) {
  const end = useRef<HTMLDivElement>(null);
  const count = ticket.messages.length;
  // Show the newest message when the ticket opens and after each reply.
  useEffect(() => {
    end.current?.scrollIntoView({ block: "nearest" });
  }, [ticket.id, count]);

  return (
    <ol aria-label="Conversation" className="m-0 flex list-none flex-col gap-3 p-0">
      {ticket.messages.map((m) => {
        const admin = m.from === "admin";
        return (
          <li
            key={m.id}
            className={cn(
              "flex max-w-[92%] flex-col gap-1 rounded-2xl px-4 py-3",
              admin ? "self-end bg-wha-ice-2" : "self-start border border-[#E8EDF5] bg-white",
            )}>
            <span className="text-xs text-wha-muted">
              <span className="font-semibold text-wha-navy">{admin ? `${m.author_name || "Admin"} (WHA)` : m.author_name || ticket.from.name}</span>
              {" · "}
              {dayTime(m.at)}
            </span>
            <p className="m-0 whitespace-pre-wrap break-words text-sm leading-6 text-wha-navy">{m.text}</p>
          </li>
        );
      })}
      <div ref={end} />
    </ol>
  );
}

function Controls({ ticket }: { ticket: TicketDetail }) {
  const admins = useSupportAdmins(true);
  const update = useUpdateTicket(ticket.id);
  const me = admins.data?.find((a) => a.is_me);
  const assignedId = ticket.assigned_to?.id ?? "";
  // The assignee may no longer be an admin: keep them in the list so the picker shows the truth.
  const missing = assignedId && admins.data && !admins.data.some((a) => a.id === assignedId);

  return (
    <div className="flex flex-col gap-4 rounded-2xl border border-[#E8EDF5] p-4">
      <div className="flex flex-wrap items-end gap-2.5">
        <label className="flex min-w-[200px] flex-1 flex-col gap-1.5">
          <span className="text-[13px] font-semibold text-wha-ink-2">Assigned to</span>
          <select
            className={cn(inputCls, "h-10 py-0")}
            value={assignedId}
            disabled={update.isPending || admins.isPending}
            onChange={(e) => update.mutate({ assigned_to: e.target.value || null })}>
            <option value="">Nobody</option>
            {missing ? <option value={assignedId}>{ticket.assigned_to?.name ?? "Someone who is no longer an admin"}</option> : null}
            {(admins.data ?? []).map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
                {a.is_me ? " (you)" : ""}
              </option>
            ))}
          </select>
        </label>
        {me && assignedId !== me.id ? (
          <Btn size="md" variant="ghost" disabled={update.isPending} onClick={() => update.mutate({ assigned_to: me.id })}>
            Assign to me
          </Btn>
        ) : null}
      </div>
      {admins.isError ? <p className="m-0 text-xs text-[#B42318]">We couldn’t load the list of admins.</p> : null}

      <ChoiceChips<TicketPriority>
        label="Priority"
        value={ticket.priority}
        onChange={(priority) => priority !== ticket.priority && update.mutate({ priority })}
        options={[
          { value: "low", label: "Low" },
          { value: "normal", label: "Normal" },
          { value: "high", label: "High" },
        ]}
      />
      <ChoiceChips<TicketStatus>
        label="Status"
        value={ticket.status}
        onChange={(status) => status !== ticket.status && update.mutate({ status })}
        options={[
          { value: "open", label: "Open" },
          { value: "waiting", label: "Waiting on them" },
          { value: "solved", label: "Solved" },
        ]}
      />
      <p className="m-0 text-xs text-wha-muted" aria-live="polite">
        {update.isPending ? "Saving…" : "Changes save straight away and are written to the audit log."}
      </p>
      {update.isError ? (
        <p role="alert" className="m-0 text-sm font-semibold text-[#B42318]">
          {update.error.message}
        </p>
      ) : null}
    </div>
  );
}

function ReplyBox({ ticket }: { ticket: TicketDetail }) {
  const reply = useReplyToTicket(ticket.id);
  const [text, setText] = useState("");
  const [sent, setSent] = useState<ReplyResult | null>(null);
  const trimmed = text.trim();
  const tooLong = trimmed.length > TEXT_MAX;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (trimmed.length < 2 || tooLong || reply.isPending) return;
    setSent(null);
    reply.mutate(trimmed, {
      onSuccess: (res) => {
        setText("");
        setSent(res);
      },
    });
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-2.5">
      <label className="flex flex-col gap-1.5">
        <span className="text-sm font-semibold text-wha-navy">Reply to {ticket.from.name}</span>
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={5}
          maxLength={TEXT_MAX + 200}
          aria-invalid={tooLong}
          className={cn(inputCls, "resize-y leading-6")}
        />
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <span className={cn("flex-1 text-xs", tooLong ? "font-semibold text-[#B42318]" : "text-wha-muted")}>
          {tooLong
            ? `Too long by ${trimmed.length - TEXT_MAX} characters.`
            : `Sent to ${ticket.from.email}${ticket.from.user_id ? " and to their notifications in the app" : ""}. The ticket then waits on them.`}
        </span>
        <Btn type="submit" variant="primary" loading={reply.isPending} disabled={trimmed.length < 2 || tooLong}>
          Send reply
        </Btn>
      </div>
      {reply.isError ? (
        <p role="alert" className="m-0 text-sm font-semibold text-[#B42318]">
          {reply.error.message}
        </p>
      ) : null}
      {sent ? (
        sent.email_sent ? (
          <Notice tone="green">Reply sent.</Notice>
        ) : (
          <Notice tone="amber">
            Your reply is saved, but the email could not be sent.
            {sent.notified ? " They were notified in the app." : " They have not been told about it."}
          </Notice>
        )
      ) : null}
    </form>
  );
}

function Body({ ticket }: { ticket: TicketDetail }) {
  const related = ticket.related ? RELATED[ticket.related.type] : null;
  return (
    <>
      <div className="flex flex-col">
        <KV k="From">
          {ticket.from.name}
          <span className="block font-normal text-wha-muted">
            <a href={`mailto:${ticket.from.email}`} className={linkCls}>
              {ticket.from.email}
            </a>
          </span>
        </KV>
        <KV k="Account">
          {ticket.from.user_id ? (
            <>
              Signed in when they wrote.{" "}
              <Link href="/super-admin/customers" className={linkCls}>
                Open Customers
              </Link>
              <span className="block text-xs font-normal text-wha-muted">Search there for their email.</span>
            </>
          ) : (
            <>
              Not signed in
              <span className="block text-xs font-normal text-wha-muted">
                The name and email are what they typed. They get replies by email only.
              </span>
            </>
          )}
        </KV>
        {ticket.from.business ? (
          <KV k="Wrote for">
            {ticket.from.business.name ? (
              <Link href={`/super-admin/businesses?highlight=${ticket.from.business.id}`} className={linkCls}>
                {ticket.from.business.name}
              </Link>
            ) : (
              "A business that no longer exists"
            )}
          </KV>
        ) : null}
        <KV k="About">{CATEGORY[ticket.category] ?? ticket.category}</KV>
        {ticket.related && related ? (
          <KV k="Linked">
            {related.label}
            {ticket.related.label ? `: ${ticket.related.label}` : ""}{" "}
            <Link href={related.href(ticket.related.id)} className={linkCls}>
              {related.link}
            </Link>
            <span className="block break-all font-label text-xs font-normal text-wha-muted">ID {ticket.related.id}</span>
            <span className="block text-xs font-normal text-wha-muted">
              Chosen by the person and not checked against their account.
              {related.exact ? "" : " The link opens the section; find it there by its ID."}
            </span>
          </KV>
        ) : null}
        <KV k="Opened">{dayTime(ticket.created_at)}</KV>
        <KV k="First reply">{ticket.first_reply_at ? dayTime(ticket.first_reply_at) : "Not yet"}</KV>
        {ticket.solved_at ? <KV k="Solved">{dayTime(ticket.solved_at)}</KV> : null}
      </div>

      <Controls ticket={ticket} />

      <SectionLabel>Conversation · times are Sydney time</SectionLabel>
      <Conversation ticket={ticket} />
      <ReplyBox key={ticket.id} ticket={ticket} />
      <p className="m-0 text-xs text-wha-muted">
        Attachments, saved replies and answering by email are not available. If they reply to the email, it is not read.
      </p>
    </>
  );
}

export default function TicketDrawer({ id, onClose }: { id: string | null; onClose: () => void }) {
  const { data, isPending, isError, error, refetch } = useTicket(id);
  const ticket = data && data.id === id ? data : null;

  return (
    <Drawer
      open={!!id}
      onClose={onClose}
      title={ticket ? ticket.number : "Ticket"}
      subtitle={ticket ? <span className="break-words text-sm font-semibold text-wha-navy">{ticket.subject}</span> : undefined}
      badge={ticket ? <Pill tone={STATUS[ticket.status].tone}>{STATUS[ticket.status].label}</Pill> : undefined}
      footer={<Btn onClick={onClose}>Close</Btn>}>
      {!id ? null : ticket ? (
        <Body ticket={ticket} />
      ) : isError ? (
        error.message === "Ticket not found" ? (
          <p role="alert" className="m-0 p-10 text-center text-sm text-wha-ink-2">
            This ticket doesn’t exist.
          </p>
        ) : (
          <ErrorState onRetry={() => refetch()} what="this ticket" />
        )
      ) : isPending ? (
        <LoadingState label="Loading ticket" />
      ) : null}
    </Drawer>
  );
}
