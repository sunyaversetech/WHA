// What GET /api/super-admin/bookings returns. Shared by the route and the screen.

export type OrderType = "service" | "ticket" | "deal";
export type OrderFilter = "all" | "services" | "tickets" | "deals";

export type AdminOrder = {
  id: string;
  /** Bookings: WHA-XXXXXX (as the app shows it). Tickets: the invoice number. Deals: the first code. */
  reference: string;
  type: OrderType;
  /** Null when the account no longer exists. Walk-in bookings use the client details the business typed in. */
  customer: { name: string | null; email: string | null } | null;
  business: { id: string; name: string; slug: string | null } | null;
  /** The service, event or deal title; null when it has been deleted. */
  title: string | null;
  /** Appointment start, event start, or (deals, events with no date) when it was made. */
  when: string;
  when_kind: "appointment" | "event" | "created";
  created_at: string;
  /** Tickets in the order, or deal codes in the claim. Null for service bookings. */
  quantity: number | null;
  /** All in A$ (dollars, not cents). */
  amount: {
    /** Bookings: the booking's price. Tickets: what the card was charged. Deals: null (not stored). */
    total: number | null;
    /**
     * Paid online. Bookings: the card charge of an in-app checkout, null when
     * the booking has no checkout record. Deals: 0 when nothing was paid
     * online, null when it was bought (the amount is not stored on the claim).
     */
    paid: number | null;
    refunded: number;
  };
  status: string;
  /** Service bookings only. */
  payment_status: string | null;
};

export type AdminOrdersResponse = {
  data: AdminOrder[];
  /** Per type, for the current search. */
  counts: Record<OrderFilter, number>;
  page: number;
  per_page: number;
  total: number;
  total_pages: number;
};
