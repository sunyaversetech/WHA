"use client";

import { useEffect, useMemo, useRef } from "react";
import { useExploreBusinesses, useExploreDeals, useExploreEvents } from "./data";
import { CloseIcon } from "../icons";
import { titleCase } from "../format";
import type { ExploreMode } from "./ExplorePage";

// The design's Filters drawer: When, Category and More (switches). Every
// change is applied to the URL straight away, so the button at the bottom
// shows the live result count. Categories come from the real listings
// (fetched without the category filter, only while the drawer is open).

type Props = {
  open: boolean;
  onClose: () => void;
  mode: ExploreMode;
  lens: "all" | "events" | "services";
  when: string;
  category: string;
  free: boolean;
  inapp: boolean;
  resultLabel: string;
  setParams: (patch: Record<string, string | null>) => void;
};

const legend = "mb-3 font-label text-[11px] font-semibold uppercase tracking-[2px] text-wha-muted";

function Switch({ on, label, onClick }: { on: boolean; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={onClick}
      className="flex items-center gap-3 border-0 border-b border-[#EDF0F6] bg-transparent py-[18px] text-left text-base font-semibold text-wha-navy">
      <span className="flex-1">{label}</span>
      <span
        aria-hidden="true"
        className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${on ? "bg-wha-navy" : "bg-[#D6DEEA]"}`}>
        <span
          className={`absolute top-[3px] h-[22px] w-[22px] rounded-full bg-white shadow transition-[left] ${on ? "left-[23px]" : "left-[3px]"}`}
        />
      </span>
    </button>
  );
}

export default function FiltersDrawer(p: Props) {
  const { open, onClose, mode, lens, when, category, free, inapp, resultLabel, setParams } = p;
  const panelRef = useRef<HTMLElement>(null);
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);
  const showEvents = mode !== "deals" && lens !== "services";
  const showBiz = mode === "search" && lens !== "events";

  const ev = useExploreEvents(open && showEvents, { category: "" });
  const bz = useExploreBusinesses(open && showBiz, { category: "" });
  const dl = useExploreDeals(open && mode === "deals", { category: "" });

  const cats = useMemo(() => {
    const counts = new Map<string, number>();
    const add = (c: unknown) => {
      if (typeof c !== "string" || !c.trim()) return;
      counts.set(c, (counts.get(c) ?? 0) + 1);
    };
    if (showEvents) for (const e of ev.data?.data ?? []) add(e.category);
    if (showBiz) for (const b of bz.data?.data ?? []) add(b.business_category);
    if (mode === "deals") for (const d of dl.data?.data ?? []) add(d.category);
    if (category && !counts.has(category)) counts.set(category, 0);
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  }, [ev.data, bz.data, dl.data, showEvents, showBiz, mode, category]);

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const opener = document.activeElement as HTMLElement | null;
    panelRef.current?.querySelector<HTMLElement>("button")?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeRef.current();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      document.removeEventListener("keydown", onKey);
      opener?.focus?.();
    };
  }, [open]);

  if (!open) return null;

  const loadingCats = (showEvents && ev.isLoading) || (showBiz && bz.isLoading) || (mode === "deals" && dl.isLoading);

  return (
    <>
      <div
        aria-hidden="true"
        onClick={onClose}
        className="s26-overlay fixed inset-0 z-[1100] bg-[rgba(3,19,39,0.45)] backdrop-blur-[4px]"
      />
      <aside
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="s26-filters-title"
        className="s26-drawer fixed bottom-3 right-3 top-3 z-[1101] flex w-[min(500px,calc(100%-24px))] flex-col overflow-hidden rounded-[30px] bg-white text-wha-navy shadow-[0_40px_100px_rgba(3,19,39,0.3)]">
        <div className="flex shrink-0 items-center gap-3 border-b border-[#EDF0F6] pb-[18px] pl-7 pr-6 pt-6">
          <h2 id="s26-filters-title" className="m-0 flex-1 font-display text-[30px] font-extrabold tracking-[-0.02em]">
            Filters
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-10 w-10 items-center justify-center rounded-full border-0 bg-[#F2F5FA]">
            <CloseIcon />
          </button>
        </div>

        <div className="s26-stg flex min-h-0 flex-1 flex-col gap-[30px] overflow-y-auto px-7 py-6">
          {showEvents && (
            <fieldset className="m-0 flex flex-col border-0 p-0">
              <legend className={legend}>When</legend>
              <div role="radiogroup" aria-label="When" className="flex gap-2">
                {[
                  { k: "today", label: "Today" },
                  { k: "weekend", label: "This weekend" },
                  { k: "any", label: "Any time" },
                ].map((o) => (
                  <button
                    key={o.k}
                    type="button"
                    role="radio"
                    aria-checked={when === o.k}
                    onClick={() => setParams({ when: o.k === "any" ? null : o.k })}
                    className={`s26-lift h-[52px] flex-1 rounded-2xl border-[1.5px] text-[15px] font-bold ${
                      when === o.k ? "border-wha-navy bg-wha-navy text-white" : "border-[#E3E9F2] bg-white text-wha-navy"
                    }`}>
                    {o.label}
                  </button>
                ))}
              </div>
            </fieldset>
          )}

          <fieldset className="m-0 border-0 p-0">
            <legend className={legend}>Category</legend>
            {loadingCats ? (
              <p className="m-0 text-sm text-wha-muted">Loading categories…</p>
            ) : cats.length === 0 ? (
              <p className="m-0 text-sm text-wha-muted">No categories yet.</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {cats.map(([c, n]) => {
                  const on = c === category;
                  return (
                    <button
                      key={c}
                      type="button"
                      aria-pressed={on}
                      onClick={() => setParams({ category: on ? null : c })}
                      className={`s26-lift inline-flex h-11 items-center gap-2 whitespace-nowrap rounded-full border-[1.5px] px-4 text-sm font-semibold ${
                        on ? "border-wha-navy bg-wha-navy text-white" : "border-[#E3E9F2] bg-white text-wha-navy"
                      }`}>
                      {titleCase(c)}
                      {n > 0 && <span className="text-xs font-medium opacity-60">{n}</span>}
                    </button>
                  );
                })}
              </div>
            )}
          </fieldset>

          {mode !== "deals" && (
            <fieldset className="m-0 flex flex-col border-0 p-0">
              <legend className={`${legend} !mb-1`}>More</legend>
              {showEvents && (
                <Switch on={free} label="Free events only" onClick={() => setParams({ free: free ? null : "1" })} />
              )}
              <Switch on={inapp} label="Book on WHA" onClick={() => setParams({ inapp: inapp ? null : "1" })} />
            </fieldset>
          )}
        </div>

        <div className="flex shrink-0 gap-2.5 border-t border-[#EDF0F6] px-6 pb-[22px] pt-4">
          <button
            type="button"
            onClick={() => setParams({ when: null, category: null, free: null, inapp: null })}
            className="s26-lift h-[52px] rounded-full border-[1.5px] border-wha-navy bg-white px-[26px] text-[15px] font-bold text-wha-navy">
            Reset
          </button>
          <button
            type="button"
            onClick={onClose}
            className="s26-lift h-[52px] flex-1 rounded-full border-0 bg-wha-navy px-[26px] text-[15px] font-bold text-white">
            Show {resultLabel.toLowerCase()}
          </button>
        </div>
      </aside>
    </>
  );
}
