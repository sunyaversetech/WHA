// What GET /api/super-admin/payouts returns. Shared by the route and the screen.

export type PayoutStatus = "pending" | "paid" | "failed";
export type PayoutFilter = "all" | PayoutStatus;

export type AdminPayout = {
  id: string;
  /** Null when the business has been deleted. */
  business: { id: string; name: string; slug: string | null } | null;
  /** The Monday (YYYY-MM-DD, Sydney) the payout is for. */
  week: string;
  /** What the payout covers. */
  items: { bookings: number; tickets: number };
  /** All in A$ (dollars, not cents). `amount` is what the business gets: gross less the WHA fee. */
  gross: number;
  fee: number;
  amount: number;
  status: PayoutStatus;
  transfer_id: string | null;
  /** Why a failed payout failed. */
  error: string | null;
  created_at: string;
  paid_at: string | null;
};

export type PayoutTotal = { count: number; gross: number; fee: number; amount: number };

export type AdminPayoutsResponse = {
  data: AdminPayout[];
  /** Every payout, by status (ignores the search): for the tiles. */
  totals: Record<PayoutStatus, PayoutTotal>;
  /** Per tab, for the current search. */
  counts: Record<PayoutFilter, number>;
  page: number;
  per_page: number;
  total: number;
  total_pages: number;
};
