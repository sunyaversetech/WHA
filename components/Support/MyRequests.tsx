"use client";

// "My requests" on /support: the signed-in person's own tickets and where each
// one stands. Signed out, it says how to see them.

import Link from "next/link";
import { useSession } from "next-auth/react";
import { useAuthModal } from "@/components/Auth/DialogLogin/use-auth-model";
import { cn } from "@/lib/utils";
import { BTN_OUTLINE, CARD, STATUS, day, useMyTickets } from "./support-api";

export default function MyRequests() {
  const { status } = useSession();
  const signedIn = status === "authenticated";
  const { onOpen } = useAuthModal();
  const { data, isPending, isError, refetch, isFetching } = useMyTickets(signedIn);

  if (status === "loading" || (signedIn && isPending)) {
    return (
      <div role="status" aria-label="Loading your requests" className="flex flex-col gap-3">
        <span className="h-[78px] animate-pulse rounded-2xl bg-wha-page motion-reduce:animate-none" />
        <span className="h-[78px] animate-pulse rounded-2xl bg-wha-page motion-reduce:animate-none" />
      </div>
    );
  }

  if (!signedIn) {
    return (
      <div className={cn(CARD, "flex flex-col items-start gap-3")}>
        <p className="m-0 text-[15px] leading-relaxed text-wha-ink-2">
          Sign in to see the requests you’ve sent from your account and reply to them. Requests sent without signing in are
          answered by email only.
        </p>
        <button type="button" className={BTN_OUTLINE} onClick={onOpen}>
          Sign in
        </button>
      </div>
    );
  }

  if (isError) {
    return (
      <div role="alert" className={cn(CARD, "flex flex-col items-start gap-3")}>
        <p className="m-0 text-[15px] text-wha-ink-2">We couldn’t load your requests.</p>
        <button type="button" className={BTN_OUTLINE} disabled={isFetching} onClick={() => refetch()}>
          Try again
        </button>
      </div>
    );
  }

  const tickets = data ?? [];
  if (!tickets.length) {
    return (
      <div className={CARD}>
        <p className="m-0 text-[15px] text-wha-ink-2">You haven’t sent any requests from this account.</p>
      </div>
    );
  }

  return (
    <ul className="m-0 flex list-none flex-col gap-3 p-0">
      {tickets.map((t) => (
        <li key={t.id}>
          <Link
            href={`/support/requests/${t.id}`}
            className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border border-wha-line bg-white px-5 py-4 transition-colors hover:border-wha-line-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wha-blue focus-visible:ring-offset-2">
            <span className="flex min-w-0 flex-1 basis-[240px] flex-col gap-0.5">
              <span className="truncate text-[15px] font-bold text-wha-navy">{t.subject}</span>
              <span className="text-[13px] text-wha-muted">
                <span className="font-label">{t.number}</span> · {t.last_message_from === "admin" ? "WHA replied" : "You wrote"} {day(t.last_message_at)}
              </span>
            </span>
            <span className={cn("inline-flex h-[26px] items-center whitespace-nowrap rounded-full px-3 text-xs font-bold", STATUS[t.status].cls)}>
              {STATUS[t.status].label}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
