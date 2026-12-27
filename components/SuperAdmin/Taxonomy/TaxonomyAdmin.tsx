"use client";

// Categories & cities (design: "taxonomy"). Read-only for now: counts come
// from the admin business, event and customer lists, grouped by the shared
// What's On category list. Changing categories or launching cities has no
// backend yet.

import { useMemo, useState } from "react";
import {
  FEED_CATEGORIES,
  businessCategories,
  eventCategory,
  mapCategory,
} from "@/server/lib/feedCategories";
import { useAdminBusinesses, useAdminEvents, useAdminUsers } from "../console/api";
import { businessCity, businessStatus, num } from "../console/format";
import {
  Btn,
  EmptyState,
  ErrorState,
  FilterTabs,
  LoadingState,
  NeedsBackend,
  PageHeader,
  SearchField,
  Table,
  TableCard,
  Td,
  Th,
  THead,
  Tr,
  WhoCell,
} from "../console/ui";
import { eventEnded } from "../Events/EventManagementTable";

type Tab = "categories" | "other" | "cities";

const cityKey = (v?: string) => (v ?? "").trim().toLowerCase();

export default function TaxonomyAdmin() {
  const [tab, setTab] = useState<Tab>("categories");
  const [q, setQ] = useState("");
  const businesses = useAdminBusinesses();
  const events = useAdminEvents();
  const users = useAdminUsers();
  const loading = businesses.isPending || events.isPending || users.isPending;
  const failed = businesses.isError || events.isError || users.isError;

  const data = useMemo(() => {
    const live = businesses.list.filter((b) => businessStatus(b) === "live" && !b.isblocked);
    const upcoming = events.list.filter((e) => !e.archived && !eventEnded(e));

    const cats = [...FEED_CATEGORIES.map((c) => ({ key: c.key as string, label: c.label })), { key: "other", label: "Other" }].map(
      (c) => ({
        ...c,
        biz: live.filter((b) => (businessCategories(b) as string[]).includes(c.key)).length,
        ev: upcoming.filter((e) => eventCategory(e) === c.key).length,
      }),
    );

    // What businesses typed that doesn't map onto a category.
    const other = new Map<string, { text: string; names: string[] }>();
    for (const b of businesses.list) {
      const raw = b.categories?.length ? b.categories : b.business_category ? [b.business_category] : [];
      for (const t of raw) {
        if (!t?.trim() || mapCategory(t) !== "other") continue;
        const k = t.trim().toLowerCase();
        const row = other.get(k) ?? { text: t.trim(), names: [] };
        row.names.push(b.business_name || "Unnamed business");
        other.set(k, row);
      }
    }

    const cities = new Map<string, { name: string; live: number; all: number; customers: number; events: number }>();
    const row = (raw?: string) => {
      const k = cityKey(raw);
      if (!k) return null;
      if (!cities.has(k)) cities.set(k, { name: businessCity({ city: raw }), live: 0, all: 0, customers: 0, events: 0 });
      return cities.get(k)!;
    };
    for (const b of businesses.list) {
      const r = row(b.city_name || b.city);
      if (!r) continue;
      r.all += 1;
      if (businessStatus(b) === "live" && !b.isblocked) r.live += 1;
    }
    for (const u of users.list) {
      const r = row(u.city_name || u.city);
      if (r) r.customers += 1;
    }
    for (const e of upcoming) {
      const r = row(e.city);
      if (r) r.events += 1;
    }

    return {
      cats,
      other: [...other.values()].sort((a, b) => b.names.length - a.names.length),
      cities: [...cities.values()].sort((a, b) => b.all + b.customers - (a.all + a.customers)),
    };
  }, [businesses.list, events.list, users.list]);

  const term = q.trim().toLowerCase();
  const catRows = data.cats.filter((c) => !term || c.label.toLowerCase().includes(term));
  const otherRows = data.other.filter((o) => !term || o.text.toLowerCase().includes(term));
  const cityRows = data.cities.filter((c) => !term || c.name.toLowerCase().includes(term));

  return (
    <>
      <PageHeader
        title="Categories & cities"
        sub="The shared category list and where businesses, customers and events are"
        actions={
          tab === "categories" ? (
            <Btn variant="primary" disabled title="Needs backend: categories can’t be added yet">
              New category
            </Btn>
          ) : tab === "cities" ? (
            <Btn variant="primary" disabled title="Needs backend: cities can’t be added yet">
              Add city
            </Btn>
          ) : null
        }
      />

      <div className="flex flex-wrap items-center gap-3">
        <FilterTabs
          label="Lists"
          tabs={[
            { key: "categories", label: "Categories", count: data.cats.length },
            { key: "other", label: "“Other” suggestions", count: data.other.length },
            { key: "cities", label: "Cities", count: data.cities.length },
          ]}
          value={tab}
          onChange={setTab}
        />
        <span className="flex-1" />
        <SearchField value={q} onChange={setQ} label="Search" />
      </div>

      <TableCard label={tab === "categories" ? "Categories" : tab === "other" ? "Other suggestions" : "Cities"}>
        {loading ? (
          <LoadingState />
        ) : failed ? (
          <ErrorState
            onRetry={() => {
              businesses.refetch();
              events.refetch();
              users.refetch();
            }}
          />
        ) : tab === "categories" ? (
          <Table>
            <THead>
              <Th first>Category</Th>
              <Th right>Live businesses</Th>
              <Th right>Upcoming events</Th>
            </THead>
            <tbody>
              {catRows.map((c) => (
                <Tr key={c.key}>
                  <Td first>
                    <WhoCell name={c.label} sub={c.key === "other" ? "Anything that doesn’t fit a category" : `Key: ${c.key}`} />
                  </Td>
                  <Td right>{num(c.biz)}</Td>
                  <Td right className="pr-5">
                    {num(c.ev)}
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        ) : tab === "other" ? (
          <>
            <Table>
              <THead>
                <Th first>Typed by businesses</Th>
                <Th right>Businesses</Th>
                <Th>Examples</Th>
              </THead>
              <tbody>
                {otherRows.map((o) => (
                  <Tr key={o.text}>
                    <Td first className="font-semibold text-wha-navy">
                      {o.text}
                    </Td>
                    <Td right>{o.names.length}</Td>
                    <Td last className="max-w-[360px] truncate text-wha-ink-2">
                      {o.names.slice(0, 3).join(", ")}
                    </Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
            {otherRows.length === 0 ? <EmptyState>Every business fits a category.</EmptyState> : null}
          </>
        ) : (
          <>
            <Table>
              <THead>
                <Th first>City</Th>
                <Th right>Live businesses</Th>
                <Th right>All businesses</Th>
                <Th right>Customers</Th>
                <Th right>Upcoming events</Th>
              </THead>
              <tbody>
                {cityRows.map((c) => (
                  <Tr key={c.name}>
                    <Td first className="font-semibold text-wha-navy">
                      {c.name}
                    </Td>
                    <Td right>{num(c.live)}</Td>
                    <Td right>{num(c.all)}</Td>
                    <Td right>{num(c.customers)}</Td>
                    <Td right className="pr-5">
                      {num(c.events)}
                    </Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
            {cityRows.length === 0 ? <EmptyState>No cities here.</EmptyState> : null}
          </>
        )}
      </TableCard>

      <NeedsBackend>
        {tab === "cities"
          ? "City launch status (live, launching, waitlist), launch dates, suburb lists, the waitlist and emailing it are in the design but have no backend. Cities here are worked out from what businesses, customers and events have saved."
          : "Adding, renaming, hiding or merging categories, and moving “Other” businesses into a category, are in the design but have no backend. The category list is fixed in code (server/lib/feedCategories.ts)."}
      </NeedsBackend>
    </>
  );
}
