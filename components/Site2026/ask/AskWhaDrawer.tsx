"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useSearchParams } from "next/navigation";
import { useSession } from "next-auth/react";
import { useAskWha } from "./use-ask-wha";
import { CITY_OPTIONS, money } from "../format";
import { Sparkle, ArrowRight, CloseIcon } from "../icons";


// Ask WHA: people type what they're after and get picks from real listings.
// Backed by the existing public endpoint POST /api/mobile/v1/ask (rules +
// Atlas Search over real events and businesses; no language model). It needs
// a place, so the drawer uses the ?city= the visitor is browsing (or their
// lat/lng), and asks them to pick a city when there's neither.

type Pick = { card: any; why?: string };
type Turn = {
  q: string;
  status: "loading" | "done" | "error";
  summary?: string;
  picks?: Pick[];
  followUps?: string[];
  filters?: unknown;
  error?: string;
};

const IDEAS = [
  "Something fun to do this weekend",
  "Free things to do with kids",
  "A barber near me",
];

function pickHref(c: any): string {
  const key = c?.slug || c?.id || "";
  if (c?.kind === "event") return `/events/${key}`;
  if (c?.kind === "deal") return `/deals/${key}`;
  return `/businesses/${key}`;
}

function pickSub(c: any): string {
  if (c?.kind === "event") return [c.time_text, c.place].filter(Boolean).join(" · ");
  if (c?.kind === "deal") return c.business?.name ?? "";
  const rating = typeof c?.rating === "number" ? `★ ${c.rating.toFixed(1)}` : "";
  return [c?.meta || c?.category_label, rating].filter(Boolean).join(" · ");
}

function pickPrice(c: any): string {
  if (c?.kind === "deal") return [c.big, c.small].filter(Boolean).join(" ");
  if (c?.free) return "Free";
  if (typeof c?.price_from === "number") return `From ${money(c.price_from)}`;
  return "";
}

export default function AskWhaDrawer() {
  const { open, closeAsk, takePending } = useAskWha();
  const searchParams = useSearchParams();
  const { data: session } = useSession();
  const urlCity = searchParams.get("city") || "";
  const lat = searchParams.get("lat");
  const lng = searchParams.get("lng");
  const [city, setCity] = useState(urlCity);
  const [q, setQ] = useState("");
  const [turns, setTurns] = useState<Turn[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);

  const hasPlace = !!city || !!(lat && lng);
  const firstName = session?.user?.name?.split(" ")[0];

  async function ask(question: string, context?: unknown) {
    const text = question.replace(/\s+/g, " ").trim();
    if (text.length < 2 || !hasPlace) return;
    setQ("");
    setTurns((t) => [...t, { q: text, status: "loading" }]);
    try {
      const body: Record<string, unknown> = {
        question: text.slice(0, 300),
        tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
      };
      if (lat && lng && !city) {
        body.lat = Number(lat);
        body.lng = Number(lng);
      } else {
        body.city = city;
      }
      if (context) body.context = context;
      const res = await fetch("/api/mobile/v1/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.data) {
        throw new Error(json?.error?.message || "Ask WHA couldn't answer that right now.");
      }
      const d = json.data;
      setTurns((t) =>
        t.map((turn, i) =>
          i === t.length - 1
            ? {
                ...turn,
                status: "done",
                summary: d.summary,
                picks: d.picks ?? [],
                followUps: d.follow_ups ?? [],
                filters: d.filters,
              }
            : turn,
        ),
      );
    } catch (err: any) {
      setTurns((t) =>
        t.map((turn, i) =>
          i === t.length - 1 ? { ...turn, status: "error", error: err?.message } : turn,
        ),
      );
    }
  }

  // Keep the city in step with the page the visitor is on.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (urlCity) setCity(urlCity);
  }, [urlCity]);

  // Open: remember focus, lock page scroll, focus the input, run a queued question.
  useEffect(() => {
    if (!open) return;
    returnFocus.current = document.activeElement as HTMLElement | null;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const t = setTimeout(() => inputRef.current?.focus(), 50);
    const pending = takePending();
    if (pending) {
      if (hasPlace) void ask(pending);
      else setQ(pending);
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeAsk();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      clearTimeout(t);
      document.body.style.overflow = prev;
      document.removeEventListener("keydown", onKey);
      returnFocus.current?.focus?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
  }, [turns]);

  if (!open) return null;

  const last = turns[turns.length - 1];

  return (
    <>
      <div
        aria-hidden="true"
        onClick={closeAsk}
        className="s26-overlay fixed inset-0 z-[1100] bg-[rgba(3,19,39,0.45)] backdrop-blur-[4px]"
      />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Ask WHA"
        className="s26-drawer fixed z-[1101] top-3 right-3 bottom-3 flex w-[min(480px,calc(100%-24px))] flex-col overflow-hidden rounded-[30px] bg-white text-wha-navy shadow-[0_40px_100px_rgba(3,19,39,0.3)]">
        <div className="flex shrink-0 items-center gap-2.5 border-b border-[#EDF0F6] px-6 py-5">
          <span className="flex text-wha-blue">
            <Sparkle />
          </span>
          <h2 className="m-0 flex-1 font-display text-2xl font-extrabold">Ask WHA</h2>
          {turns.length > 0 && (
            <button
              type="button"
              onClick={() => setTurns([])}
              className="border-0 bg-transparent text-sm font-bold text-wha-blue-dark">
              New chat
            </button>
          )}
          <button
            type="button"
            onClick={closeAsk}
            aria-label="Close"
            className="flex h-10 w-10 items-center justify-center rounded-full border-0 bg-[#F2F5FA]">
            <CloseIcon />
          </button>
        </div>

        <div ref={listRef} className="flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto px-6 py-5">
          <label className="flex items-center gap-2 text-sm text-wha-muted">
            <span className="font-label text-[11px] font-semibold uppercase tracking-[1.2px]">Looking in</span>
            <select
              value={city}
              onChange={(e) => setCity(e.target.value)}
              className="h-9 rounded-full border-[1.5px] border-wha-line bg-white px-3 text-sm font-bold text-wha-navy">
              {lat && lng && <option value="">Near you</option>}
              {!lat && <option value="">Choose a city</option>}
              {CITY_OPTIONS.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>

          {turns.length === 0 && (
            <div className="s26-stg flex flex-col gap-2.5">
              <div className="rounded-[20px] bg-wha-page px-[18px] py-4 text-[15px] leading-relaxed">
                {firstName ? `Hi ${firstName}. ` : "Hi. "}Ask me anything about what&rsquo;s on, places to go or
                people to book{city ? ` in ${city}` : ""}.
              </div>
              {IDEAS.map((idea) => (
                <button
                  key={idea}
                  type="button"
                  disabled={!hasPlace}
                  onClick={() => ask(idea)}
                  className="s26-lift h-11 self-start rounded-full border-[1.5px] border-wha-line bg-white px-4 text-sm font-bold text-wha-navy disabled:opacity-50">
                  {idea}
                </button>
              ))}
            </div>
          )}

          {turns.map((t, i) => (
            <div key={i} className="s26-stg flex flex-col gap-2.5">
              <div className="max-w-[82%] self-end rounded-[20px_20px_6px_20px] bg-wha-navy px-4 py-3 text-[15px] text-white">
                {t.q}
              </div>
              {t.status === "loading" && (
                <div role="status" className="rounded-[20px_20px_20px_6px] bg-wha-page px-4 py-3.5 text-[15px] text-wha-muted">
                  Looking…
                </div>
              )}
              {t.status === "error" && (
                <div role="alert" className="rounded-[20px_20px_20px_6px] bg-wha-page px-4 py-3.5 text-[15px]">
                  {t.error || "Something went wrong. Try again in a moment."}
                </div>
              )}
              {t.status === "done" && (
                <>
                  {t.summary && (
                    <div className="rounded-[20px_20px_20px_6px] bg-wha-page px-4 py-3.5 text-[15px] leading-relaxed">
                      {t.summary}
                    </div>
                  )}
                  {(t.picks ?? []).map(({ card, why }) => (
                    <Link
                      key={`${card.kind}-${card.id}`}
                      href={pickHref(card)}
                      onClick={closeAsk}
                      className="s26-lift flex items-center gap-3 rounded-[18px] border border-[#E8EDF5] bg-white p-2.5 text-wha-navy hover:text-wha-navy">
                      <span className="s26-lazy relative h-[60px] w-[60px] shrink-0 overflow-hidden rounded-xl">
                        {card.image && (
                          <Image src={card.image} alt="" fill sizes="60px" className="object-cover" />
                        )}
                      </span>
                      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <span className="truncate font-bold">{card.title}</span>
                        <span className="truncate text-[13px] text-wha-muted">{why || pickSub(card)}</span>
                      </span>
                      {pickPrice(card) && <span className="shrink-0 text-sm font-bold">{pickPrice(card)}</span>}
                    </Link>
                  ))}
                  {i === turns.length - 1 && (t.followUps?.length ?? 0) > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {t.followUps!.map((f) => (
                        <button
                          key={f}
                          type="button"
                          onClick={() => ask(f, t.filters)}
                          className="s26-lift h-10 rounded-full border-[1.5px] border-wha-line bg-white px-3.5 text-[13px] font-bold text-wha-navy">
                          {f}
                        </button>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void ask(q, last?.status === "done" ? last.filters : undefined);
          }}
          className="flex shrink-0 gap-2.5 border-t border-[#EDF0F6] px-[18px] pb-[18px] pt-3.5">
          <input
            ref={inputRef}
            aria-label="Ask WHA a question"
            placeholder={hasPlace ? "Ask about events, places or services" : "Choose a city above first"}
            value={q}
            maxLength={300}
            onChange={(e) => setQ(e.target.value)}
            className="h-[52px] min-w-0 flex-1 rounded-full border-[1.5px] border-wha-line px-5 text-[15px] text-wha-navy outline-none focus:border-wha-blue"
          />
          <button
            type="submit"
            aria-label="Send"
            disabled={!hasPlace || q.trim().length < 2 || last?.status === "loading"}
            className="s26-lift flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-full border-0 bg-wha-navy text-white disabled:opacity-50">
            <ArrowRight />
          </button>
        </form>
      </aside>
    </>
  );
}
