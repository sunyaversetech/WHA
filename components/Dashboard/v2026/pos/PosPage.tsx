"use client";
// The register: sell services, products and custom amounts in person, take
// what's owing on bookings, and look back at a day's sales. Payments here go
// straight to the business, so they are not part of WHA payouts.
import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { Btn, Notice, PageHeader, Tabs } from "../ui";
import { usePosBizId, usePosBooking, usePosCatalog, usePosShifts } from "./api";
import { Products } from "./Products";
import { Readers } from "./Readers";
import { Register } from "./Register";
import { Sales } from "./Sales";
import { Shift } from "./Shift";

type Tab = "register" | "shift" | "sales" | "products" | "readers";

/** `selling`: the staff register, which leaves products and GST to the dashboard. */
export default function PosPage({ selling = false }: { selling?: boolean }) {
  const bizId = usePosBizId();
  const bookingId = useSearchParams().get("booking");
  const catalog = usePosCatalog();
  const booking = usePosBooking(bookingId);
  const [tab, setTab] = useState<Tab>("register");
  const shifts = usePosShifts();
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
          { value: "shift", label: "Shift" },
          { value: "sales", label: "Sales" },
          ...(canManage && !selling ? [{ value: "products" as const, label: "Products & GST" }, { value: "readers" as const, label: "Card readers" }] : []),
        ]}
      />
      {catalog.isError && !catalog.data ? <Notice tone="red">We couldn’t open the register. {catalog.error.message}</Notice> : null}
      {bookingId && booking.isError ? <Notice tone="red">We couldn’t load that booking. {booking.error.message}</Notice> : null}
      {bookingId && booking.isSuccess && !booking.data ? <Notice tone="amber">There’s nothing left to pay on that booking.</Notice> : null}
      {tab === "register" && shifts.data?.in_use && !shifts.data.current ? (
        <Notice
          tone="amber"
          action={
            <Btn size="sm" onClick={() => setTab("shift")}>
              Start a shift
            </Btn>
          }>
          No shift is open, so cash you take now won’t be in a cash count.
        </Notice>
      ) : null}
      {ready ? (
        <>
          {/* Hidden, not removed, so a sale in progress survives a look at another tab. */}
          <div hidden={tab !== "register"}>
            <Register key={`${bizId}-${bookingId ?? ""}`} catalog={catalog.data} firstBooking={booking.data ?? null} />
          </div>
          <div hidden={tab !== "sales"}>
            <Sales key={bizId} canManage={canManage} active={tab === "sales"} />
          </div>
          {tab === "shift" ? <Shift key={bizId} canManage={canManage} /> : null}
          {tab === "readers" && canManage && !selling ? <Readers /> : null}
          {tab === "products" && canManage && !selling ? <Products catalog={catalog.data} /> : null}
        </>
      ) : !catalog.isError ? (
        <span role="status" aria-label="Loading the register" className="block h-64 animate-pulse rounded-2xl bg-[#E2E9F5]" />
      ) : null}
    </div>
  );
}
