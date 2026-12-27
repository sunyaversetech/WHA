"use client";

// Rewards: the person's points balance and history from
// GET /api/mobile/v1/me/points (accepts the website session). Points are
// spent at checkout in the WHA app; the website checkout doesn't take them yet.

import { AccountPageTitle } from "./AccountShell";
import { useAccountPoints, type PointsEntry } from "./account-api";

function fmtDate(iso: string) {
  return new Date(iso)
    .toLocaleDateString("en-AU", {
      weekday: "short",
      day: "numeric",
      month: "short",
      year: "numeric",
    })
    .replace(",", "");
}

function fmtPts(n: number) {
  const abs = Math.abs(n).toLocaleString("en-AU");
  return n < 0 ? `−${abs}` : `+${abs}`;
}

function HistoryRow({ e }: { e: PointsEntry }) {
  const when =
    e.kind === "pending" && e.lands_at
      ? `Lands ${fmtDate(e.lands_at)}`
      : fmtDate(e.date);
  return (
    <li className="flex items-center gap-4 border-b border-wha-line px-1 py-4">
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="font-bold">{e.title}</span>
        <span className="text-[13px] text-wha-muted">
          {[e.sub, when].filter(Boolean).join(" · ")}
        </span>
      </span>
      <span className="flex flex-col items-end">
        <span className="font-display text-lg font-extrabold">
          {fmtPts(e.pts)}
          <span className="sr-only"> points</span>
        </span>
        {e.kind === "pending" && (
          <span className="text-xs font-semibold text-wha-blue-dark">
            Pending
          </span>
        )}
      </span>
    </li>
  );
}

export default function AccountRewards() {
  const { data, isLoading, isError, refetch } = useAccountPoints();

  return (
    <section className="flex flex-col gap-5" aria-labelledby="rewards-title">
      <AccountPageTitle id="rewards-title">Rewards</AccountPageTitle>

      <div className="relative flex flex-wrap items-center gap-7 overflow-hidden rounded-[30px] bg-wha-navy p-7 text-white sm:p-9">
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -top-40 -right-24 h-[380px] w-[380px] rounded-full bg-[radial-gradient(circle,rgba(55,113,219,0.6),rgba(55,113,219,0)_70%)]"
        />
        <span className="relative flex flex-1 flex-col gap-1.5">
          <span className="font-label text-xs font-semibold tracking-[2px] text-[#9DB6E3] uppercase">
            Your points
          </span>
          {isLoading ? (
            <span
              className="h-[76px] w-48 animate-pulse rounded-2xl bg-white/10"
              aria-label="Loading your points"
            />
          ) : isError || !data ? (
            <span className="text-[15px] text-[#C9D6EE]">
              We couldn&apos;t load your points.{" "}
              <button
                type="button"
                onClick={() => refetch()}
                className="font-bold text-white underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white">
                Try again
              </button>
            </span>
          ) : (
            <>
              <span className="font-display text-[56px] leading-none font-extrabold sm:text-[76px]">
                {data.balance.toLocaleString("en-AU")}
              </span>
              <span className="text-[15px] text-[#C9D6EE]">
                Worth A${data.balance_value.toFixed(2)} off a booking or tickets
                {data.pending > 0 &&
                  ` · ${data.pending.toLocaleString("en-AU")} more on the way`}
              </span>
            </>
          )}
        </span>
        <span className="relative max-w-[300px] text-sm leading-relaxed text-[#C9D6EE]">
          Earn 1 point for every A$1 you pay. 50 bonus points for your first
          review of a place you&apos;ve been. 100 points take A$1 off at
          checkout in the WHA app.
        </span>
      </div>

      <h2 className="mt-2 font-display text-2xl font-extrabold">History</h2>
      {isLoading ? (
        <ul className="flex flex-col gap-2" aria-busy="true" aria-label="Loading">
          {[0, 1, 2].map((i) => (
            <li key={i} className="h-14 animate-pulse rounded-xl bg-white" />
          ))}
        </ul>
      ) : data && data.history.length > 0 ? (
        <ul className="flex flex-col">
          {data.history.map((e) => (
            <HistoryRow key={e.id} e={e} />
          ))}
        </ul>
      ) : data ? (
        <p className="m-0 text-wha-muted">
          No points yet. Book something or buy tickets and your points will
          show here.
        </p>
      ) : null}
    </section>
  );
}
