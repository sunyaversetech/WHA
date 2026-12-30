"use client";

// One of the signed-in person's own support requests: the conversation and a
// reply box. A reply puts a solved request back with WHA.

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { Loader2 } from "lucide-react";
import { useAuthModal } from "@/components/Auth/DialogLogin/use-auth-model";
import { cn } from "@/lib/utils";
import {
  BTN_OUTLINE,
  BTN_PRIMARY,
  CARD,
  CATEGORIES,
  INPUT,
  LINK,
  MESSAGES_MAX,
  STATUS,
  SupportApiError,
  TEXT_MAX,
  dayTime,
  useMyTicket,
  useSendReply,
  type MyTicketDetail,
} from "./support-api";

function Back() {
  return (
    <Link href="/support#my-requests" className={cn(LINK, "self-start text-sm")}>
      ← Back to support
    </Link>
  );
}

function ReplyForm({ ticket }: { ticket: MyTicketDetail }) {
  const uid = useId();
  const reply = useSendReply(ticket.id);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);
  const trimmed = text.trim();
  const left = TEXT_MAX - trimmed.length;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (reply.isPending) return;
    setSent(false);
    const problem = trimmed.length < 2 ? "Write your message" : left < 0 ? `Keep your message under ${TEXT_MAX} characters` : null;
    setError(problem);
    if (problem) {
      box.current?.focus();
      return;
    }
    reply.mutate(trimmed, {
      onSuccess: () => {
        setText("");
        setSent(true);
      },
      onError: (err) => {
        setError(`${err.message} Your message has not been sent.`);
        box.current?.focus();
      },
    });
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-3" aria-busy={reply.isPending}>
      <label htmlFor={`${uid}-reply`} className="text-sm font-bold text-wha-navy">
        {ticket.status === "solved" ? "Still need help? Reply to reopen this request" : "Your reply"}
      </label>
      <textarea
        ref={box}
        id={`${uid}-reply`}
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={5}
        aria-invalid={!!error}
        aria-describedby={error ? `${uid}-error` : left < 200 ? `${uid}-count` : undefined}
        className={cn(INPUT, "resize-y py-3 leading-relaxed")}
      />
      {error ? (
        <span id={`${uid}-error`} role="alert" className="text-[13px] font-semibold text-red-700">
          {error}
        </span>
      ) : left < 200 ? (
        <span id={`${uid}-count`} className={cn("text-[13px]", left < 0 ? "font-semibold text-red-700" : "text-wha-muted")}>
          {left < 0 ? `Too long by ${-left} characters.` : `${left} characters left.`}
        </span>
      ) : null}
      <div className="flex flex-wrap items-center gap-4">
        <button type="submit" disabled={reply.isPending} className={BTN_PRIMARY}>
          {reply.isPending ? <Loader2 aria-hidden="true" size={18} className="animate-spin motion-reduce:animate-none" /> : null}
          {reply.isPending ? "Sending…" : "Send reply"}
        </button>
        <span role="status" className="text-sm font-semibold text-[#1C7A45]">
          {sent ? "Sent. This request is with WHA." : ""}
        </span>
      </div>
    </form>
  );
}

function Conversation({ ticket }: { ticket: MyTicketDetail }) {
  return (
    <ol aria-label="Conversation" className="m-0 flex list-none flex-col gap-3 p-0">
      {ticket.messages.map((m) => {
        const wha = m.from === "admin";
        return (
          <li
            key={m.id}
            className={cn(
              "flex max-w-[92%] flex-col gap-1 rounded-2xl px-4 py-3",
              wha ? "self-start border border-wha-line bg-white" : "self-end bg-wha-ice-2",
            )}>
            <span className="text-[13px] text-wha-muted">
              <span className="font-bold text-wha-navy">{wha ? m.author_name || "WHA Support" : "You"}</span> · {dayTime(m.at)}
            </span>
            <p className="m-0 whitespace-pre-wrap break-words text-[15px] leading-relaxed text-wha-navy">{m.text}</p>
          </li>
        );
      })}
    </ol>
  );
}

export default function TicketView({ id }: { id: string }) {
  const { status } = useSession();
  const signedIn = status === "authenticated";
  const { onOpen } = useAuthModal();
  const validId = /^[a-f0-9]{24}$/i.test(id);
  const { data: ticket, isPending, isError, error, refetch, isFetching } = useMyTicket(id, signedIn && validId);
  const heading = useRef<HTMLHeadingElement>(null);

  const loaded = !!ticket;
  useEffect(() => {
    if (loaded) heading.current?.focus();
  }, [loaded]);

  if (status === "loading" || (signedIn && validId && isPending)) {
    return (
      <div role="status" aria-label="Loading your request" className="flex flex-col gap-3">
        <span className="h-10 w-2/3 animate-pulse rounded-2xl bg-wha-page motion-reduce:animate-none" />
        <span className="h-[120px] animate-pulse rounded-2xl bg-wha-page motion-reduce:animate-none" />
        <span className="h-[120px] animate-pulse rounded-2xl bg-wha-page motion-reduce:animate-none" />
      </div>
    );
  }

  if (!signedIn) {
    return (
      <div className="flex flex-col gap-5">
        <Back />
        <div className={cn(CARD, "flex flex-col items-start gap-3")}>
          <h1 className="m-0 font-display text-2xl font-bold text-wha-navy">Sign in to see this request</h1>
          <p className="m-0 text-[15px] leading-relaxed text-wha-ink-2">You can only open requests sent from your own account.</p>
          <button type="button" className={BTN_OUTLINE} onClick={onOpen}>
            Sign in
          </button>
        </div>
      </div>
    );
  }

  const missing = !validId || (error instanceof SupportApiError && error.status === 404);
  if (missing || isError || !ticket) {
    return (
      <div className="flex flex-col gap-5">
        <Back />
        <div role="alert" className={cn(CARD, "flex flex-col items-start gap-3")}>
          <h1 className="m-0 font-display text-2xl font-bold text-wha-navy">
            {missing ? "We couldn’t find that request" : "We couldn’t load this request"}
          </h1>
          <p className="m-0 text-[15px] leading-relaxed text-wha-ink-2">
            {missing ? "It may have been sent from a different account, or without signing in." : "Check your connection and try again."}
          </p>
          {missing ? null : (
            <button type="button" className={BTN_OUTLINE} disabled={isFetching} onClick={() => refetch()}>
              Try again
            </button>
          )}
        </div>
      </div>
    );
  }

  const category = CATEGORIES.find((c) => c.value === ticket.category)?.label;
  const full = ticket.messages.length >= MESSAGES_MAX;

  return (
    <div className="flex flex-col gap-6">
      <Back />
      <header className="flex flex-col gap-2.5">
        <h1 ref={heading} tabIndex={-1} className="m-0 break-words font-display text-3xl font-extrabold tracking-tight text-wha-navy outline-none">
          {ticket.subject}
        </h1>
        <p className="m-0 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-wha-muted">
          <span className={cn("inline-flex h-[26px] items-center rounded-full px-3 text-xs font-bold", STATUS[ticket.status].cls)}>
            {STATUS[ticket.status].label}
          </span>
          <span>
            Ticket <span className="font-label text-wha-navy">{ticket.number}</span>
          </span>
          {category ? <span>{category}</span> : null}
          <span>Sent {dayTime(ticket.created_at)}</span>
        </p>
      </header>

      <Conversation ticket={ticket} />

      <div className={CARD}>
        {full ? (
          <p className="m-0 text-[15px] leading-relaxed text-wha-ink-2">
            This conversation is full.{" "}
            <Link href="/support#contact" className={LINK}>
              Send a new request
            </Link>{" "}
            and quote {ticket.number}.
          </p>
        ) : (
          <ReplyForm ticket={ticket} />
        )}
      </div>
    </div>
  );
}
