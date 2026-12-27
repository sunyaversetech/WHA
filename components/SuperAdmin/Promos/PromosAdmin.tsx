"use client";

// Promo codes & deals (design: "promos"). WHA-funded promo codes have no
// backend yet; business deals and the ticket codes businesses add to their
// events come from the existing admin deals and events routes.

import React, { useMemo, useState } from "react";
import { useAdminDeals, useAdminEvents } from "../console/api";
import { num } from "../console/format";
import {
  Btn,
  EmptyState,
  ErrorState,
  FilterTabs,
  KpiTile,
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
import DealsTable, { dealState } from "../Deals/DealsTable";

type Tab = "codes" | "deals" | "tickets";

export default function PromosAdmin({ initialTab = "deals" }: { initialTab?: Tab }) {
  const [tab, setTab] = useState<Tab>(initialTab);
  const [q, setQ] = useState("");
  const [now] = useState(() => Date.now());
  const deals = useAdminDeals();
  const events = useAdminEvents();

  const ticketCodes = useMemo(
    () =>
      events.list.flatMap((e) =>
        (e.promo_codes ?? [])
          .filter((p) => p.code)
          .map((p, i) => ({
            id: `${e._id}-${p._id ?? i}`,
            code: p.code as string,
            discount: p.discount_percentage ?? null,
            used: p.used ?? 0,
            limit: p.limit ?? null,
            event: e.title,
            business: e.user?.business_name || e.host_name || "—",
            image: e.image,
          })),
      ),
    [events.list],
  );

  const activeDeals = deals.list.filter((d) => dealState(d, now) === "active").length;
  const term = q.trim().toLowerCase();
  const dealRows = deals.list.filter(
    (d) => !term || [d.title, d.deal_code, d.user?.business_name, d.city].some((v) => v?.toLowerCase().includes(term)),
  );
  const codeRows = ticketCodes.filter(
    (c) => !term || [c.code, c.event, c.business].some((v) => v?.toLowerCase().includes(term)),
  );

  return (
    <>
      <PageHeader
        title="Promo codes & deals"
        sub="Discounts WHA pays for, and the deals and ticket codes businesses run"
        actions={
          tab === "codes" ? (
            <Btn variant="primary" disabled title="Needs backend: WHA promo codes can’t be created yet">
              New promo code
            </Btn>
          ) : null
        }
      />

      {!deals.isPending && !events.isPending ? (
        <div className="grid grid-cols-2 gap-3.5 xl:grid-cols-4">
          <KpiTile label="Active business deals" value={num(activeDeals)} sub={`${num(deals.list.length)} in total`} />
          <KpiTile
            label="Deal redemptions"
            value={num(deals.list.reduce((s, d) => s + (d.current_redemptions || 0), 0))}
            sub="All time"
          />
          <KpiTile label="Event ticket codes" value={num(ticketCodes.length)} />
          <KpiTile label="WHA promo codes" value="—" sub="Needs backend" />
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        <FilterTabs
          label="Promotion type"
          tabs={[
            { key: "codes", label: "WHA codes" },
            { key: "deals", label: "Business deals", count: deals.list.length },
            { key: "tickets", label: "Event ticket codes", count: ticketCodes.length },
          ]}
          value={tab}
          onChange={setTab}
        />
        <span className="flex-1" />
        {tab !== "codes" ? <SearchField value={q} onChange={setQ} label="Search codes or businesses" /> : null}
      </div>

      {tab === "codes" ? (
        <>
          <NeedsBackend>
            WHA-funded promo codes (for example A$10 off a first booking) need a promo code model, checkout support and admin
            routes to create, pause and limit codes. Nothing below is data.
          </NeedsBackend>
          <TableCard label="WHA codes">
            <Table>
              <THead>
                <Th first>Code</Th>
                <Th>Who can use it</Th>
                <Th right>Used</Th>
                <Th right>Limit</Th>
                <Th right>Cost to WHA</Th>
                <Th>Dates</Th>
                <Th>Status</Th>
              </THead>
            </Table>
            <EmptyState>No WHA promo codes yet. This list fills in once the backend exists.</EmptyState>
          </TableCard>
        </>
      ) : tab === "deals" ? (
        <>
          <TableCard label="Business deals">
            {deals.isPending ? (
              <LoadingState label="Loading deals" />
            ) : deals.isError ? (
              <ErrorState onRetry={() => deals.refetch()} what="deals" />
            ) : (
              <DealsTable data={dealRows} now={now} />
            )}
          </TableCard>
          <NeedsBackend>
            Automatic flags for deals that break the rules (for example alcohol-only offers) and approve / pause actions are in
            the design but have no backend yet. Deals can be removed.
          </NeedsBackend>
        </>
      ) : (
        <TableCard label="Event ticket codes">
          {events.isPending ? (
            <LoadingState label="Loading ticket codes" />
          ) : events.isError ? (
            <ErrorState onRetry={() => events.refetch()} what="ticket codes" />
          ) : (
            <>
              <Table>
                <THead>
                  <Th first>Code</Th>
                  <Th>Event</Th>
                  <Th>Business</Th>
                  <Th right>Discount</Th>
                  <Th right>Used</Th>
                  <Th right>Limit</Th>
                </THead>
                <tbody>
                  {codeRows.map((c) => (
                    <Tr key={c.id}>
                      <Td first className="font-label font-semibold text-wha-navy">
                        {c.code}
                      </Td>
                      <Td>
                        <WhoCell name={c.event} src={c.image} square />
                      </Td>
                      <Td>{c.business}</Td>
                      <Td right>{c.discount != null ? `${c.discount}%` : "—"}</Td>
                      <Td right>{num(c.used)}</Td>
                      <Td right className="pr-5">
                        {c.limit != null ? num(c.limit) : "No limit"}
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
              {codeRows.length === 0 ? <EmptyState>No ticket codes here.</EmptyState> : null}
            </>
          )}
        </TableCard>
      )}
    </>
  );
}
