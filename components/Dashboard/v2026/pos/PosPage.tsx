"use client";
// The register: sell services, products and custom amounts in person, take
// what's owing on bookings, and look back at a day's sales. Payments here go
// straight to the business, so they are not part of WHA payouts.
import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { useBizId } from "../api";
import { Notice, PageHeader, Tabs } from "../ui";
import { usePosBooking, usePosCatalog } from "./api";
import { Products } from "./Products";
import { Register } from "./Register";
import { Sales } from "./Sales";

type Tab = "register" | "sales" | "products";

export default function PosPage() {
  const bizId = useBizId();
  const bookingId = useSearchParams().get("booking");
  const catalog = usePosCatalog();
  const booking = usePosBooking(bookingId);
  const [tab, setTab] = useState<Tab>("register");
  const canManage = !!catalog.data?.can_manage;
  const ready = catalog.data && (!bookingId || !booking.isLoading);

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title="Register" sub="Sell in person and keep a record of cash and card sales" />
      <Tabs
        label="Register sections"
        value={tab}
        onSelect={setTab}
        items={[
          { value: "register", label: "Sell" },
          { value: "sales", label: "Sales" },
          ...(canManage ? [{ value: "products" as const, label: "Products & GST" }] : []),
        ]}
      />
      {catalog.isError && !catalog.data ? <Notice tone="red">We couldn’t open the register. {catalog.error.message}</Notice> : null}
      {bookingId && booking.isError ? <Notice tone="red">We couldn’t load that booking. {booking.error.message}</Notice> : null}
      {bookingId && booking.isSuccess && !booking.data ? <Notice tone="amber">There’s nothing left to pay on that booking.</Notice> : null}
      {ready ? (
        <>
          {/* Hidden, not removed, so a sale in progress survives a look at another tab. */}
          <div hidden={tab !== "register"}>
            <Register key={`${bizId}-${bookingId ?? ""}`} catalog={catalog.data} firstBooking={booking.data ?? null} />
          </div>
          <div hidden={tab !== "sales"}>
            <Sales key={bizId} canManage={canManage} active={tab === "sales"} />
          </div>
          {tab === "products" && canManage ? <Products catalog={catalog.data} /> : null}
        </>
      ) : !catalog.isError ? (
        <span role="status" aria-label="Loading the register" className="block h-64 animate-pulse rounded-2xl bg-[#E2E9F5]" />
      ) : null}
    </div>
  );
}
