"use client";

// Pick an event or a business (a "service" in the feed API) from the admin
// lists already loaded for the console.

import { useMemo, useState } from "react";
import { useAdminBusinesses, useAdminEvents } from "../console/api";
import { businessCity, businessStatus, shortDate } from "../console/format";
import type { PlacementKind } from "../console/types";
import { Avatar, ChoiceChips, focusRing, inputCls } from "../console/ui";
import { eventEnded } from "../Events/EventManagementTable";
import { cn } from "@/lib/utils";

export type PickedItem = { kind: PlacementKind; id: string; title: string };

/** Titles for ids of events and businesses, for showing collection items. */
export function useItemTitles() {
  const events = useAdminEvents();
  const businesses = useAdminBusinesses();
  return useMemo(() => {
    const m = new Map<string, string>();
    for (const e of events.list) m.set(`event:${e._id}`, e.title);
    for (const b of businesses.list) m.set(`service:${b._id}`, b.business_name || "Unnamed business");
    return m;
  }, [events.list, businesses.list]);
}

export default function ItemPicker({
  value,
  onChange,
  exclude = [],
}: {
  value: PickedItem | null;
  onChange: (v: PickedItem) => void;
  exclude?: string[];
}) {
  const [kind, setKind] = useState<PlacementKind>(value?.kind ?? "event");
  const [q, setQ] = useState("");
  const events = useAdminEvents();
  const businesses = useAdminBusinesses();
  const term = q.trim().toLowerCase();

  const options = useMemo(() => {
    const list =
      kind === "event"
        ? events.list
            .filter((e) => !e.archived && !eventEnded(e))
            .map((e) => ({
              id: e._id,
              title: e.title,
              sub: [shortDate(e.dateRange?.from), e.user?.business_name, businessCity({ city: e.city })]
                .filter((x) => x && x !== "—")
                .join(" · "),
              image: e.image,
            }))
        : businesses.list
            .filter((b) => businessStatus(b) === "live" && !b.isblocked)
            .map((b) => ({
              id: b._id,
              title: b.business_name || "Unnamed business",
              sub: [b.categories?.[0] || b.business_category, businessCity(b)].filter((x) => x && x !== "—").join(" · "),
              image: b.image,
            }));
    return list
      .filter((o) => !exclude.includes(`${kind}:${o.id}`))
      .filter((o) => !term || o.title.toLowerCase().includes(term) || o.sub.toLowerCase().includes(term))
      .slice(0, 8);
  }, [kind, events.list, businesses.list, term, exclude]);

  return (
    <div className="flex flex-col gap-3">
      <ChoiceChips
        label="What is it?"
        options={[
          { value: "event", label: "Event" },
          { value: "service", label: "Business" },
        ]}
        value={kind}
        onChange={(k) => {
          setKind(k);
          setQ("");
        }}
      />
      <label className="flex flex-col gap-1.5">
        <span className="text-[13px] font-semibold text-wha-ink-2">
          Search {kind === "event" ? "upcoming events" : "live businesses"}
        </span>
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} className={inputCls} placeholder="Type a name" />
      </label>
      <div role="radiogroup" aria-label={kind === "event" ? "Events" : "Businesses"} className="flex flex-col gap-1.5">
        {options.map((o) => {
          const on = value?.kind === kind && value.id === o.id;
          return (
            <button
              key={o.id}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => onChange({ kind, id: o.id, title: o.title })}
              className={cn(
                "flex items-center gap-3 rounded-xl border-[1.5px] px-3 py-2 text-left transition-colors",
                on ? "border-wha-navy bg-wha-ice-2" : "border-[#EDF0F6] bg-white hover:bg-[#F7F9FE]",
                focusRing,
              )}>
              <Avatar name={o.title} src={o.image} square dark size={32} />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-sm font-semibold text-wha-navy">{o.title}</span>
                {o.sub ? <span className="truncate text-xs text-wha-muted">{o.sub}</span> : null}
              </span>
            </button>
          );
        })}
        {options.length === 0 ? (
          <span className="text-sm text-wha-muted">
            {events.isPending || businesses.isPending ? "Loading…" : "Nothing matches."}
          </span>
        ) : null}
      </div>
    </div>
  );
}
