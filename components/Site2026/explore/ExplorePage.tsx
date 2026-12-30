"use client";

import { useMemo, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import ExploreCard from "../cards/ExploreCard";
import FiltersDrawer from "./FiltersDrawer";
import { ExploreGridSkeleton } from "./ExploreSkeleton";
import { useExploreBusinesses, useExploreDeals, useExploreEvents } from "./data";
import { ChevronDown, CloseIcon, FiltersIcon } from "../icons";
import {
  businessArea,
  businessCategory,
  businessHref,
  businessImage,
  businessName,
  businessPriceFrom,
  businessRating,
  dayWindows,
  dealHref,
  eventBadge,
  eventDay,
  eventHref,
  eventIsFree,
  eventOverlaps,
  eventPriceLabel,
  eventVenue,
  eventWhen,
  money,
  money2,
  ratingLabel,
  titleCase,
} from "../format";

// Explore (the design's "explore" page): a big "What's on in <city>" title, a
// sticky glass filter bar (Show tabs, Today / This weekend, Sort, Filters),
// active-filter chips and the card grid. Everything lives in the URL, so
// links, the back button and the server prefetch keep working. Changing a
// tab or filter updates the URL in place with the History API (which
// useSearchParams follows) instead of navigating: the page is not fetched
// from the server again, the lists already in the browser are reused, and a
// list that does need fetching shows the card skeleton while it loads.
//   tab=all|events|services  when=today|weekend  category=…  free=1
//   inapp=1  sort=rec|soon|near|rate  search=…  city=… (lat/lng/radius too)
// Used by /search (all three), /events (events only) and /deals (deals).

export type ExploreMode = "search" | "events" | "deals";
type Lens = "all" | "events" | "services";
type Item = { kind: "event" | "service" | "deal"; key: string; raw: any };

const PAGE = 24;

const SORTS: Record<ExploreMode, { v: string; label: string }[]> = {
  search: [
    { v: "rec", label: "Recommended" },
    { v: "soon", label: "Soonest" },
    { v: "near", label: "Nearest" },
    { v: "rate", label: "Highest rated" },
  ],
  events: [
    { v: "rec", label: "Recommended" },
    { v: "soon", label: "Soonest" },
    { v: "near", label: "Nearest" },
  ],
  deals: [
    { v: "rec", label: "Recommended" },
    { v: "ending", label: "Ending soonest" },
    { v: "discount", label: "Biggest discount" },
  ],
};

function dist(x: any): number {
  return typeof x?.distance === "number" ? x.distance : Number.POSITIVE_INFINITY;
}

export default function ExplorePage({ mode: pageMode = "search" }: { mode?: ExploreMode }) {
  const pathname = usePathname();
  // /events only lists events. Picking another tab there moves the URL to
  // /search in place (see pickLens), and the page then behaves as Explore.
  const mode: ExploreMode = pageMode === "events" && pathname === "/search" ? "search" : pageMode;
  const sp = useSearchParams();
  const [shown, setShown] = useState(PAGE);
  const [drawer, setDrawer] = useState(false);

  const lens: Lens =
    mode === "events"
      ? "events"
      : sp.get("tab") === "events" || sp.get("tab") === "services"
        ? (sp.get("tab") as Lens)
        : "all";
  const when = sp.get("when") === "today" || sp.get("when") === "weekend" ? sp.get("when")! : "any";
  const free = sp.get("free") === "1";
  const inapp = sp.get("inapp") === "1";
  const category = sp.get("category") || "";
  const search = sp.get("search") || sp.get("service") || "";
  const sortList = SORTS[mode];
  const sort = sortList.some((s) => s.v === sp.get("sort")) ? sp.get("sort")! : "rec";
  const city = sp.get("city") || "";
  const near = !city && !!sp.get("lat") && !!sp.get("lng");
  const place = city || (near ? "your area" : "Australia");

  const wantEvents = mode !== "deals" && lens !== "services";
  const wantBiz = mode === "search" && lens !== "events" && !free;
  const events = useExploreEvents(wantEvents);
  const biz = useExploreBusinesses(wantBiz);
  const deals = useExploreDeals(mode === "deals");

  const setParams = (patch: Record<string, string | null>) => {
    const p = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(patch)) {
      if (v == null || v === "") p.delete(k);
      else p.set(k, v);
    }
    setShown(PAGE);
    const qs = p.toString();
    // No navigation: just the URL. The data hooks read the new parameters.
    window.history.replaceState(null, "", `${pathname}${qs ? `?${qs}` : ""}`);
  };

  const loading =
    (wantEvents && events.isLoading) || (wantBiz && biz.isLoading) || (mode === "deals" && deals.isLoading);

  const items: Item[] = useMemo(() => {
    const { today, weekendFrom, weekendTo } = dayWindows();
    const out: Item[] = [];
    if (mode === "deals") {
      const now = new Date();
      for (const d of deals.data?.data ?? []) {
        if (d?.valid_till && new Date(d.valid_till) < now) continue;
        out.push({ kind: "deal", key: `d-${d._id}`, raw: d });
      }
      if (sort === "ending")
        out.sort((a, b) => new Date(a.raw.valid_till).getTime() - new Date(b.raw.valid_till).getTime());
      if (sort === "discount")
        out.sort((a, b) => (b.raw.discount_percentage ?? 0) - (a.raw.discount_percentage ?? 0));
      return out;
    }
    if (wantEvents) {
      for (const e of events.data?.data ?? []) {
        if (when === "today" && !eventOverlaps(e, today, today)) continue;
        if (when === "weekend" && !eventOverlaps(e, weekendFrom, weekendTo)) continue;
        if (free && !eventIsFree(e)) continue;
        if (inapp && e.price_category !== "paid" && e.price_category !== "registration") continue;
        out.push({ kind: "event", key: `e-${e._id}`, raw: e });
      }
    }
    if (wantBiz) {
      for (const b of biz.data?.data ?? []) {
        if (inapp && !(b.services ?? []).some((s: any) => s?.is_active)) continue;
        out.push({ kind: "service", key: `b-${b._id}`, raw: b });
      }
    }
    const byDate = (a: Item, b: Item) => {
      const da = eventDay(a.raw) ?? "9999";
      const db = eventDay(b.raw) ?? "9999";
      return da < db ? -1 : da > db ? 1 : 0;
    };
    const bizScore = (x: Item) =>
      (x.raw.isSponsor ? 10 : 0) + (businessRating(x.raw)?.avg ?? 0);
    out.sort((a, b) => {
      if (sort === "near") return dist(a.raw) - dist(b.raw);
      if (sort === "rate") {
        const ra = a.kind === "service" ? (businessRating(a.raw)?.avg ?? 0) : -1;
        const rb = b.kind === "service" ? (businessRating(b.raw)?.avg ?? 0) : -1;
        return rb - ra || (a.kind === "event" && b.kind === "event" ? byDate(a, b) : 0);
      }
      // Recommended and Soonest: events by date first, then services.
      if (a.kind !== b.kind) return a.kind === "event" ? -1 : 1;
      if (a.kind === "event") return byDate(a, b);
      return sort === "soon" ? 0 : bizScore(b) - bizScore(a);
    });
    return out;
  }, [mode, deals.data, events.data, biz.data, wantEvents, wantBiz, when, free, inapp, sort]);

  const hasDistance = items.some((i) => Number.isFinite(dist(i.raw)));
  const visibleSorts = sortList.filter((s) => s.v !== "near" || hasDistance || sort === "near");

  const chips: { label: string; clear: Record<string, null> }[] = [
    ...(when !== "any" ? [{ label: when === "today" ? "Today" : "This weekend", clear: { when: null } }] : []),
    ...(category ? [{ label: titleCase(category), clear: { category: null } }] : []),
    ...(free ? [{ label: "Free events only", clear: { free: null } }] : []),
    ...(inapp ? [{ label: "Book on WHA", clear: { inapp: null } }] : []),
    ...(search ? [{ label: `“${search}”`, clear: { search: null, service: null } }] : []),
  ];
  const filterCount = chips.filter((c) => !("search" in c.clear)).length;
  const clearAll = () =>
    setParams({ when: null, category: null, free: null, inapp: null, search: null, service: null });

  const noun = mode === "deals" ? "deal" : lens === "events" ? "event" : lens === "services" ? "service" : "result";
  const countLabel = loading ? "Loading" : `${items.length} ${noun}${items.length === 1 ? "" : "s"}`;
  const titleLead = mode === "deals" ? "Deals in" : mode === "events" ? "Events in" : "What’s on in";

  const lensTabs: { k: Lens; label: string }[] = [
    { k: "all", label: "What’s On" },
    { k: "events", label: "Events" },
    { k: "services", label: "Services" },
  ];
  const pickLens = (k: Lens) => {
    if (mode === "events") {
      if (k === "events") return;
      // /events only lists events; the other tabs live on /search. Move the
      // URL there without loading a new page (Back returns to /events).
      const p = new URLSearchParams(sp.toString());
      if (k === "all") p.delete("tab");
      else p.set("tab", k);
      if (k === "services") {
        p.delete("free");
        p.delete("when");
      }
      setShown(PAGE);
      const qs = p.toString();
      window.history.pushState(null, "", `/search${qs ? `?${qs}` : ""}`);
      return;
    }
    setParams({ tab: k === "all" ? null : k, ...(k === "services" ? { free: null, when: null } : {}) });
  };

  return (
    <main className="s26-pg bg-wha-page text-wha-navy">
      <div className="mx-auto flex w-full max-w-[1520px] flex-col gap-7 px-[clamp(20px,4vw,64px)] pb-10 pt-6 md:pt-8">
        <div className="flex flex-col gap-3.5">
          <span className="s26-word font-label text-xs font-semibold uppercase tracking-[2px] text-wha-blue-dark" aria-live="polite">
            Explore · {countLabel}
          </span>
          <h1 className="s26-big m-0 font-display text-[clamp(48px,7.4vw,120px)] font-extrabold leading-[0.92] tracking-[-0.045em]">
            <span className="s26-word s26-w2">{titleLead}</span>{" "}
            <span className="s26-word s26-w3 s26-outlineN">{place}</span>
          </h1>
        </div>

        <div className="s26-fbar sticky top-[82px] z-[5] flex flex-wrap items-center gap-3 rounded-[34px] border border-[#E8EDF5] bg-white/85 p-2.5 shadow-[0_14px_40px_rgba(5,30,58,0.08)] backdrop-blur-[16px] backdrop-saturate-[1.4] md:top-[100px]">
          {mode !== "deals" && (
            <div role="group" aria-label="Show" className="flex gap-1 rounded-[26px] bg-[#F1F4F9] p-1">
              {lensTabs.map((t) => (
                <button
                  key={t.k}
                  type="button"
                  aria-pressed={lens === t.k}
                  onClick={() => pickLens(t.k)}
                  className={`h-10 whitespace-nowrap rounded-full px-3.5 text-sm font-bold md:px-4 ${
                    lens === t.k ? "bg-white text-wha-navy shadow-[0_2px_8px_rgba(5,30,58,0.1)]" : "bg-transparent text-wha-muted hover:text-wha-navy"
                  }`}>
                  {t.label}
                </button>
              ))}
            </div>
          )}
          {mode !== "deals" && lens !== "services" && (
            <>
              <span aria-hidden="true" className="hidden h-7 w-px bg-wha-line md:block" />
              <div className="hidden gap-2 md:flex">
                {[
                  { k: "today", label: "Today" },
                  { k: "weekend", label: "This weekend" },
                ].map((o) => (
                  <button
                    key={o.k}
                    type="button"
                    aria-pressed={when === o.k}
                    onClick={() => setParams({ when: when === o.k ? null : o.k })}
                    className={`s26-lift h-11 whitespace-nowrap rounded-full border-[1.5px] px-[18px] text-sm font-bold ${
                      when === o.k ? "border-wha-navy bg-wha-navy text-white" : "border-[#E3E9F2] bg-white text-wha-navy"
                    }`}>
                    {o.label}
                  </button>
                ))}
              </div>
            </>
          )}
          <span className="flex-1" />
          <label className="relative flex items-center">
            <span className="mr-2.5 hidden font-label text-[11px] font-semibold uppercase tracking-[1.2px] text-wha-muted md:inline">
              Sort
            </span>
            <span className="sr-only md:hidden">Sort by</span>
            <select
              value={sort}
              onChange={(e) => setParams({ sort: e.target.value === "rec" ? null : e.target.value })}
              className="h-11 cursor-pointer appearance-none rounded-full border-[1.5px] border-[#E3E9F2] bg-white pl-[18px] pr-10 text-sm font-bold text-wha-navy">
              {visibleSorts.map((o) => (
                <option key={o.v} value={o.v}>
                  {o.label}
                </option>
              ))}
            </select>
            <ChevronDown className="pointer-events-none absolute right-4 text-wha-navy" />
          </label>
          <button
            type="button"
            onClick={() => setDrawer(true)}
            aria-haspopup="dialog"
            aria-label={filterCount ? `Filters, ${filterCount} on` : "Filters"}
            className="s26-lift flex h-11 items-center gap-2.5 rounded-full border-0 bg-wha-navy pl-[18px] pr-2.5 text-sm font-bold text-white">
            <FiltersIcon />
            Filters
            {filterCount > 0 ? (
              <span className="flex h-6 min-w-6 items-center justify-center rounded-full bg-white px-[7px] text-xs text-wha-navy">
                {filterCount}
              </span>
            ) : (
              <span className="w-2" />
            )}
          </button>
        </div>

        {chips.length > 0 && (
          <div className="s26-stg -mt-2 flex flex-wrap items-center gap-2">
            {chips.map((c) => (
              <button
                key={c.label}
                type="button"
                onClick={() => setParams(c.clear)}
                aria-label={`Remove filter: ${c.label}`}
                className="s26-lift flex h-[34px] items-center gap-1.5 rounded-full border-[1.5px] border-[#D6E3FA] bg-wha-ice-2 pl-3.5 pr-2.5 text-[13px] font-bold text-wha-navy">
                {c.label}
                <CloseIcon size={14} />
              </button>
            ))}
            <button
              type="button"
              onClick={clearAll}
              className="border-0 bg-transparent px-1.5 text-sm font-bold text-wha-blue-dark">
              Clear all
            </button>
          </div>
        )}

        {loading ? (
          <ExploreGridSkeleton />
        ) : items.length === 0 ? (
          <div className="flex flex-col items-start gap-3 rounded-[20px] border border-[#E8EDF5] bg-white px-[22px] py-[18px]">
            <p className="m-0 text-base text-wha-ink-2">
              {chips.length
                ? "No exact matches. Try taking a filter off."
                : `Nothing listed${place === "Australia" ? "" : ` in ${place}`} yet. Try another city.`}
            </p>
            {chips.length > 0 && (
              <button type="button" onClick={clearAll} className="border-0 bg-transparent p-0 text-sm font-bold text-wha-blue-dark">
                Clear all filters
              </button>
            )}
          </div>
        ) : (
          <>
            <ul className="s26-stg m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(min(360px,100%),1fr))] gap-x-7 gap-y-9 p-0">
              {items.slice(0, shown).map((it, i) => (
                <li key={it.key} className="flex">{renderCard(it, i < 3)}</li>
              ))}
            </ul>
            {items.length > shown && (
              <button
                type="button"
                onClick={() => setShown((n) => n + PAGE)}
                className="s26-lift mx-auto h-[52px] rounded-full border-[1.5px] border-wha-navy bg-white px-[26px] text-[15px] font-bold text-wha-navy">
                Show more
              </button>
            )}
          </>
        )}
      </div>

      <FiltersDrawer
        open={drawer}
        onClose={() => setDrawer(false)}
        mode={mode}
        lens={lens}
        when={when}
        category={category}
        free={free}
        inapp={inapp}
        resultLabel={countLabel}
        setParams={setParams}
      />
    </main>
  );
}

function renderCard(it: Item, priority: boolean) {
  const x = it.raw;
  if (it.kind === "event") {
    return (
      <ExploreCard
        href={eventHref(x)}
        title={x.title}
        image={x.image || null}
        kindLabel="Event"
        category={titleCase(x.category)}
        eyebrow={eventWhen(x)}
        place={eventVenue(x)}
        price={eventPriceLabel(x)}
        badge={eventBadge(x)}
        save={{ id: String(x._id), kind: "Event" }}
        priority={priority}
      />
    );
  }
  if (it.kind === "service") {
    const from = businessPriceFrom(x);
    return (
      <ExploreCard
        href={businessHref(x)}
        title={businessName(x)}
        image={businessImage(x)}
        kindLabel="Service"
        category={businessCategory(x)}
        eyebrow={[businessCategory(x), businessArea(x)].filter(Boolean).join(" · ")}
        place={ratingLabel(x)}
        pin={false}
        price={from != null ? `From ${money(from)}` : ""}
        save={{ id: String(x._id), kind: "User" }}
        priority={priority}
      />
    );
  }
  const pct = Number(x.discount_percentage) || 0;
  const price = typeof x.price === "number" ? x.price : null;
  const after = price != null && pct > 0 ? price - (price * pct) / 100 : price;
  const till = x.valid_till
    ? new Intl.DateTimeFormat("en-AU", { day: "numeric", month: "short" }).format(new Date(x.valid_till))
    : "";
  return (
    <ExploreCard
      href={dealHref(x)}
      title={x.title}
      image={x.image || x.user?.image || null}
      kindLabel="Deal"
      category={titleCase(x.category)}
      eyebrow={[pct > 0 ? `${pct}% off` : "", till ? `Until ${till}` : ""].filter(Boolean).join(" · ")}
      place={x.user?.business_name || ""}
      pin={false}
      price={after != null ? money2(after) : ""}
      save={{ id: String(x._id), kind: "Deal" }}
      priority={priority}
    />
  );
}
