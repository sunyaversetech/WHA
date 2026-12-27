"use client";

// Featured & collections (design: "featured"): the What's On carousel and
// collections in the app, through the existing /api/super-admin/feed routes.

import { useState } from "react";
import { toast } from "sonner";
import { useCollections, usePlacementMutations, usePlacements } from "../console/api";
import type { FeedPlacement } from "../console/types";
import {
  Btn,
  EmptyState,
  ErrorState,
  FilterTabs,
  LoadingState,
  NeedsBackend,
  PageHeader,
  Pill,
  SearchField,
  Table,
  TableCard,
  Td,
  Th,
  THead,
  Tr,
} from "../console/ui";
import CollectionDrawer, { howChosen } from "./CollectionDrawer";
import PlacementDrawer from "./PlacementDrawer";
import { TAG_LABEL, citiesLabel, dateRangeLabel, placementState } from "./shared";

type Tab = "featured" | "collections" | "sponsored";
type Open = { type: "placement" | "collection"; id: string | "new" } | null;

export default function FeaturedAdmin() {
  const [tab, setTab] = useState<Tab>("featured");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<Open>(null);
  const [now] = useState(() => Date.now());
  const placements = usePlacements();
  const collections = useCollections();
  const { update } = usePlacementMutations();

  const pl = placements.data?.data ?? [];
  const co = collections.data?.data ?? [];
  const term = q.trim().toLowerCase();
  const plRows = pl.filter((p) => !term || (p.item?.title ?? "").toLowerCase().includes(term) || p.pitch.toLowerCase().includes(term));
  const coRows = co.filter((c) => !term || c.title.toLowerCase().includes(term) || c.key.includes(term));

  const positions = {
    top: pl.length ? Math.min(...pl.map((p) => p.position)) - 1 : 0,
    end: pl.length ? Math.max(...pl.map((p) => p.position)) + 1 : 0,
  };

  /** Swap a card with its neighbour, then number the carousel 0, 1, 2… */
  const move = async (p: FeedPlacement, dir: -1 | 1) => {
    const order = [...pl];
    const i = order.findIndex((x) => x.id === p.id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= order.length) return;
    [order[i], order[j]] = [order[j], order[i]];
    try {
      await Promise.all(
        order.map((x, k) => (x.position === k ? null : update.mutateAsync({ id: x.id, position: k }))),
      );
      toast.success(`Moved to position ${j + 1}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn’t move the card");
    }
  };

  const openPlacement = open?.type === "placement" && open.id !== "new" ? pl.find((p) => p.id === open.id) : null;
  const openIndex = openPlacement ? pl.indexOf(openPlacement) : -1;
  const openCollection = open?.type === "collection" && open.id !== "new" ? co.find((c) => c.id === open.id) : null;
  const liveCount = pl.filter((p) => placementState(p, now).label === "Live").length;

  return (
    <>
      <PageHeader
        title="Featured & collections"
        sub="What customers see first on What’s On in the app"
        actions={
          tab === "featured" ? (
            <Btn variant="primary" onClick={() => setOpen({ type: "placement", id: "new" })}>
              Add to Featured
            </Btn>
          ) : tab === "collections" ? (
            <Btn variant="primary" onClick={() => setOpen({ type: "collection", id: "new" })}>
              New collection
            </Btn>
          ) : null
        }
      />

      <div className="flex flex-wrap items-center gap-3">
        <FilterTabs
          label="What’s On sections"
          tabs={[
            { key: "featured", label: "Featured", count: pl.length },
            { key: "collections", label: "Collections", count: co.length },
            { key: "sponsored", label: "Sponsored requests" },
          ]}
          value={tab}
          onChange={setTab}
        />
        <span className="flex-1" />
        {tab === "featured" ? (
          <span className="text-[13px] text-wha-muted">{liveCount} live in the carousel</span>
        ) : null}
        {tab !== "sponsored" ? <SearchField value={q} onChange={setQ} label="Search" /> : null}
      </div>

      {tab === "featured" ? (
        <TableCard label="Featured">
          {placements.isPending ? (
            <LoadingState label="Loading featured cards" />
          ) : placements.isError ? (
            <ErrorState onRetry={() => placements.refetch()} what="the featured cards" />
          ) : (
            <>
              <Table>
                <THead>
                  <Th first>#</Th>
                  <Th>Item</Th>
                  <Th>Label</Th>
                  <Th>Dates</Th>
                  <Th>Cities</Th>
                  <Th>Status</Th>
                  <Th>
                    <span className="sr-only">Actions</span>
                  </Th>
                </THead>
                <tbody>
                  {plRows.map((p) => {
                    const st = placementState(p, now);
                    return (
                      <Tr key={p.id}>
                        <Td first className="font-display font-bold text-wha-navy">
                          {pl.indexOf(p) + 1}
                        </Td>
                        <Td>
                          <span className="flex flex-col">
                            <span className="max-w-[280px] truncate font-semibold text-wha-navy">
                              {p.item?.title ?? "Item no longer exists"}
                            </span>
                            <span className="max-w-[280px] truncate text-xs text-wha-muted">
                              {p.kind === "event" ? "Event" : "Business"}
                              {p.pitch ? ` · ${p.pitch}` : ""}
                            </span>
                          </span>
                        </Td>
                        <Td>{TAG_LABEL[p.tag]}</Td>
                        <Td>{dateRangeLabel(p.starts_at, p.ends_at)}</Td>
                        <Td className="max-w-[180px] truncate">{citiesLabel(p.cities)}</Td>
                        <Td>
                          <Pill tone={st.tone}>{st.label}</Pill>
                        </Td>
                        <Td last right>
                          <Btn
                            size="sm"
                            onClick={() => setOpen({ type: "placement", id: p.id })}
                            aria-label={`Open ${p.item?.title ?? "card"}`}>
                            Open
                          </Btn>
                        </Td>
                      </Tr>
                    );
                  })}
                </tbody>
              </Table>
              {plRows.length === 0 ? (
                <EmptyState>
                  {term
                    ? "Nothing matches your search."
                    : "No hand-picked cards. The app fills the carousel with sponsored and new listings."}
                </EmptyState>
              ) : null}
            </>
          )}
        </TableCard>
      ) : tab === "collections" ? (
        <TableCard label="Collections">
          {collections.isPending ? (
            <LoadingState label="Loading collections" />
          ) : collections.isError ? (
            <ErrorState onRetry={() => collections.refetch()} what="collections" />
          ) : (
            <>
              <Table>
                <THead>
                  <Th first>Collection</Th>
                  <Th>How items are chosen</Th>
                  <Th right>Size</Th>
                  <Th>Cities</Th>
                  <Th>Status</Th>
                  <Th>
                    <span className="sr-only">Actions</span>
                  </Th>
                </THead>
                <tbody>
                  {coRows.map((c) => (
                    <Tr key={c.id}>
                      <Td first>
                        <span className="flex flex-col">
                          <span className="font-semibold text-wha-navy">{c.title}</span>
                          <span className="max-w-[280px] truncate text-xs text-wha-muted">{c.subtitle || c.key}</span>
                        </span>
                      </Td>
                      <Td className="max-w-[320px] truncate">{howChosen(c)}</Td>
                      <Td right>{c.limit}</Td>
                      <Td className="max-w-[180px] truncate">{citiesLabel(c.cities)}</Td>
                      <Td>{c.active ? <Pill tone="green">Live</Pill> : <Pill tone="grey">Draft</Pill>}</Td>
                      <Td last right>
                        <Btn size="sm" onClick={() => setOpen({ type: "collection", id: c.id })} aria-label={`Open ${c.title}`}>
                          Open
                        </Btn>
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
              {coRows.length === 0 ? <EmptyState>{term ? "Nothing matches your search." : "No collections yet."}</EmptyState> : null}
            </>
          )}
        </TableCard>
      ) : (
        <>
          <NeedsBackend>
            Businesses can’t request or pay for a sponsored spot yet. This view needs a sponsored-request model, payment for
            the spot and approve / decline routes. Until then, add sponsored cards by hand under Featured with the “Sponsored”
            label.
          </NeedsBackend>
          <TableCard label="Sponsored requests">
            <Table>
              <THead>
                <Th first>Business</Th>
                <Th>Length</Th>
                <Th right>Price</Th>
                <Th>Requested</Th>
                <Th>Status</Th>
              </THead>
            </Table>
            <EmptyState>No requests. This list fills in once the backend exists.</EmptyState>
          </TableCard>
        </>
      )}

      {open?.type === "placement" && (open.id === "new" || openPlacement) ? (
        <PlacementDrawer
          key={open.id}
          placement={openPlacement ?? null}
          positions={positions}
          rank={openIndex >= 0 ? openIndex + 1 : undefined}
          now={now}
          canMove={{ up: openIndex > 0, down: openIndex >= 0 && openIndex < pl.length - 1 }}
          onMove={(d) => openPlacement && move(openPlacement, d)}
          onClose={() => setOpen(null)}
        />
      ) : null}
      {open?.type === "collection" && (open.id === "new" || openCollection) ? (
        <CollectionDrawer
          key={open.id}
          collection={openCollection ?? null}
          nextPosition={co.length ? Math.max(...co.map((c) => c.position)) + 1 : 0}
          onClose={() => setOpen(null)}
        />
      ) : null}
    </>
  );
}
