"use client";

// Data hook for the Reports section (GET /api/super-admin/reports).

import { keepPreviousData, useQuery } from "@tanstack/react-query";

export type ReportNumbers = {
  new_customers: number;
  new_businesses: number;
  businesses_live: number;
  bookings: number;
  bookings_value: number;
  ticket_orders: number;
  tickets: number;
  tickets_value: number;
  sales_value: number;
  wha_fee: number;
  ticket_fees: number;
  payouts: number;
  payouts_amount: number;
};

export type ReportRow = ReportNumbers & {
  /** "YYYY-MM", a Sydney calendar month. */
  month: string;
  label: string;
  /** The month in progress. */
  partial: boolean;
};

export type MarketplaceReport = {
  months: 6 | 12;
  timezone: string;
  from: string;
  to: string;
  generated_at: string;
  rows: ReportRow[];
  totals: ReportNumbers;
};

export function useMarketplaceReport(months: 6 | 12) {
  return useQuery({
    queryKey: ["super-admin", "reports", months],
    queryFn: async () => {
      const res = await fetch(`/api/super-admin/reports?months=${months}`, {
        credentials: "same-origin",
        headers: { Accept: "application/json" },
        cache: "no-store",
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) throw new Error((json && typeof json.error === "string" && json.error) || `Request failed (${res.status})`);
      return json as MarketplaceReport;
    },
    // Keep the last range on screen while the other one loads.
    placeholderData: keepPreviousData,
  });
}
