"use client";

// Page tabs whose open tab lives in the URL hash (#reviews, #location…), so
// a tab can be linked to and survives a reload. Used by the business and
// event pages.
//
// The hash is read through useSyncExternalStore: the server render (which
// has no hash) and the first client render agree, both showing the default
// tab, and the hash takes over straight after hydration.
//
// Pages keep every panel in the HTML and only hide the inactive ones, so
// search and answer engines still read all of it.

import { useSyncExternalStore } from "react";
import { cn } from "@/lib/utils";

function subscribe(onChange: () => void) {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
}
const readHash = () => window.location.hash.slice(1);
const serverHash = () => "";

/** The current URL hash without the leading "#". */
export function useUrlHash(): string {
  return useSyncExternalStore(subscribe, readHash, serverHash);
}

/** Open a tab: put it in the hash without jumping the page to it. */
export function selectHashTab(id: string) {
  const url = `${window.location.pathname}${window.location.search}#${id}`;
  window.history.replaceState(window.history.state, "", url);
  // replaceState doesn't fire hashchange; announce it so useUrlHash updates.
  window.dispatchEvent(new HashChangeEvent("hashchange"));
}

export type HashTab = { id: string; label: string; count?: number };

/**
 * The pill tab bar (WAI-ARIA tabs, automatic activation: arrow keys, Home
 * and End move and open). Each tab controls the element with id
 * `${idPrefix}-panel-${tab.id}`; give that panel role="tabpanel" and
 * aria-labelledby `${idPrefix}-tab-${tab.id}`.
 */
export function HashTabList({
  tabs,
  active,
  idPrefix,
  label,
  className,
}: {
  tabs: HashTab[];
  active: string;
  idPrefix: string;
  label: string;
  className?: string;
}) {
  const onKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    const i = tabs.findIndex((t) => t.id === active);
    let next = -1;
    if (e.key === "ArrowRight") next = (i + 1) % tabs.length;
    else if (e.key === "ArrowLeft") next = (i - 1 + tabs.length) % tabs.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = tabs.length - 1;
    if (next < 0) return;
    e.preventDefault();
    selectHashTab(tabs[next].id);
    document.getElementById(`${idPrefix}-tab-${tabs[next].id}`)?.focus();
  };

  return (
    <div
      role="tablist"
      aria-label={label}
      className={cn(
        "s26-noscroll flex max-w-full gap-1.5 self-start overflow-x-auto rounded-[30px] border border-[#E8EDF5] bg-white p-1.5",
        className,
      )}>
      {tabs.map((t) => {
        const selected = t.id === active;
        return (
          <button
            key={t.id}
            type="button"
            role="tab"
            id={`${idPrefix}-tab-${t.id}`}
            aria-selected={selected}
            aria-controls={`${idPrefix}-panel-${t.id}`}
            tabIndex={selected ? 0 : -1}
            onClick={() => selectHashTab(t.id)}
            onKeyDown={onKeyDown}
            className={cn(
              "flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-4 text-sm font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wha-blue",
              selected ? "bg-wha-navy text-white" : "text-wha-navy hover:bg-wha-ice",
            )}>
            {t.label}
            {t.count ? (
              <span
                className={cn(
                  "text-xs font-semibold",
                  selected ? "text-white/70" : "text-wha-muted",
                )}>
                {t.count}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
