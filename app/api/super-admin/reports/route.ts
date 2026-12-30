import { NextRequest, NextResponse } from "next/server";
import { connectToDb } from "@/lib/db";
import User from "@/server/models/Auth.model";
import Business from "@/server/models/Business.model";
import Booking from "@/server/models/Booking.model";
import { EventTicketPurchase } from "@/server/models/EventTicketPurchase.model";
import Payout from "@/server/models/Payout.model";
import { requireSuperAdmin } from "@/server/lib/superAdminAuth";
import { dayStart, localDate } from "@/server/lib/feedTime";

// Month-by-month numbers for the whole marketplace (admin console).
// GET ?months=6|12 : one row per Sydney calendar month, oldest first, ending
// with the month in progress (partial: true), plus totals.
//
// Money follows the business report (server/lib/reports.ts) so the two agree:
//   bookings        bookings whose start time is in the month and that weren't
//                   cancelled, refunded or a no-show
//   bookings_value  paid in the app (by the month it was booked: the price
//                   after the deal, less refunds) plus paid at the venue (by
//                   the month it happened, once arrived or completed)
//   tickets_value   ticket prices of orders that weren't refunded, without the
//                   booking fee or card surcharge
// All amounts are stored and returned in A$ (not cents).

const TZ = "Australia/Sydney";
const DEAD = ["cancelled", "no_show", "refunded"];
const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const monthOf = (field: string) => ({ $dateToString: { format: "%Y-%m", date: field, timezone: TZ } });
const round2 = (v: unknown) => Math.round((Number(v) || 0) * 100) / 100;

const emptyRow = () => ({
  new_customers: 0,
  new_businesses: 0,
  businesses_live: 0,
  bookings: 0,
  bookings_value: 0,
  ticket_orders: 0,
  tickets: 0,
  tickets_value: 0,
  sales_value: 0,
  wha_fee: 0,
  ticket_fees: 0,
  payouts: 0,
  payouts_amount: 0,
});
type Numbers = ReturnType<typeof emptyRow>;

export async function GET(req: NextRequest) {
  try {
    const auth = await requireSuperAdmin();
    if (!auth.ok) return auth.response;

    const raw = req.nextUrl.searchParams.get("months") ?? "6";
    if (raw !== "6" && raw !== "12") return NextResponse.json({ error: "months must be 6 or 12" }, { status: 400 });
    const months = Number(raw);

    // The months covered, as Sydney calendar months, ending with this one.
    const now = new Date();
    const [y, m] = localDate(now, TZ).split("-").map(Number);
    const keys: string[] = [];
    for (let i = months - 1; i >= 0; i--) {
      const d = new Date(Date.UTC(y, m - 1 - i, 1));
      keys.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`);
    }
    const next = new Date(Date.UTC(y, m, 1));
    const from = dayStart(`${keys[0]}-01`, TZ);
    const to = dayStart(`${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, "0")}-01`, TZ);
    const span = { $gte: from, $lt: to };

    await connectToDb();
    const [customers, businesses, wentLive, bookings, appSales, tickets, payouts] = await Promise.all([
      // The same accounts the Customers section lists.
      User.aggregate([{ $match: { category: "user", createdAt: span } }, { $group: { _id: monthOf("$createdAt"), n: { $sum: 1 } } }]),
      Business.aggregate([{ $match: { createdAt: span } }, { $group: { _id: monthOf("$createdAt"), n: { $sum: 1 } } }]),
      Business.aggregate([{ $match: { went_live_at: span } }, { $group: { _id: monthOf("$went_live_at"), n: { $sum: 1 } } }]),
      // By when the booking happens: the count, and what was paid at the venue.
      Booking.aggregate([
        { $match: { start_time: span, status: { $nin: DEAD } } },
        {
          $group: {
            _id: monthOf("$start_time"),
            n: { $sum: 1 },
            venue: {
              $sum: {
                $cond: [
                  { $in: ["$status", ["completed", "arrived"]] },
                  // Paid in the app: only what was left for the venue. Otherwise the whole price.
                  { $cond: [{ $eq: [{ $type: "$payment" }, "object"] }, { $ifNull: ["$payment.due_at_venue", 0] }, { $ifNull: ["$total_price", 0] }] },
                  0,
                ],
              },
            },
          },
        },
      ]),
      // By when it was booked: what was paid in the app and kept after refunds
      // (points given back are stored in points, 100 to the dollar).
      Booking.aggregate([
        { $match: { created_at: span, payment: { $exists: true }, payment_status: { $in: ["paid", "partially_refunded", "refunded"] } } },
        {
          $group: {
            _id: monthOf("$created_at"),
            app: {
              $sum: {
                $max: [
                  0,
                  {
                    $subtract: [
                      { $subtract: [{ $ifNull: ["$payment.pay_now", 0] }, { $ifNull: ["$payment.refunded_amount", 0] }] },
                      { $divide: [{ $ifNull: ["$payment.points_returned", 0] }, 100] },
                    ],
                  },
                ],
              },
            },
          },
        },
      ]),
      EventTicketPurchase.aggregate([
        { $match: { createdAt: span, status: { $ne: "refunded" } } },
        {
          $group: {
            _id: monthOf("$createdAt"),
            orders: { $sum: 1 },
            tickets: { $sum: { $sum: "$items.quantity" } },
            value: { $sum: { $ifNull: ["$ticketTotal", 0] } },
            fees: { $sum: { $ifNull: ["$serviceFee", 0] } },
          },
        },
      ]),
      Payout.aggregate([
        { $match: { status: "paid", paid_at: span } },
        { $group: { _id: monthOf("$paid_at"), n: { $sum: 1 }, amount: { $sum: "$amount" }, fee: { $sum: "$fee" } } },
      ]),
    ]);

    const byMonth = new Map<string, Numbers>(keys.map((k) => [k, emptyRow()]));
    const put = (rows: any[], fill: (row: Numbers, r: any) => void) => {
      for (const r of rows) {
        const row = byMonth.get(r._id);
        if (row) fill(row, r);
      }
    };
    put(customers, (row, r) => (row.new_customers = r.n));
    put(businesses, (row, r) => (row.new_businesses = r.n));
    put(wentLive, (row, r) => (row.businesses_live = r.n));
    put(bookings, (row, r) => {
      row.bookings = r.n;
      row.bookings_value += Number(r.venue) || 0;
    });
    put(appSales, (row, r) => (row.bookings_value += Number(r.app) || 0));
    put(tickets, (row, r) => {
      row.ticket_orders = r.orders;
      row.tickets = r.tickets;
      row.tickets_value = r.value;
      row.ticket_fees = r.fees;
    });
    put(payouts, (row, r) => {
      row.payouts = r.n;
      row.payouts_amount = r.amount;
      row.wha_fee = r.fee;
    });

    const MONEY: (keyof Numbers)[] = ["bookings_value", "tickets_value", "sales_value", "wha_fee", "ticket_fees", "payouts_amount"];
    const totals = emptyRow();
    const rows = keys.map((key, i) => {
      const n = byMonth.get(key)!;
      n.sales_value = n.bookings_value + n.tickets_value;
      for (const k of MONEY) n[k] = round2(n[k]);
      for (const k of Object.keys(totals) as (keyof Numbers)[]) totals[k] += n[k];
      const [yy, mm] = key.split("-").map(Number);
      return { month: key, label: `${MONTH_NAMES[mm - 1]} ${yy}`, partial: i === keys.length - 1, ...n };
    });
    for (const k of MONEY) totals[k] = round2(totals[k]);

    return NextResponse.json({
      months,
      timezone: TZ,
      from: from.toISOString(),
      to: to.toISOString(),
      generated_at: now.toISOString(),
      rows,
      totals,
    });
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || "Internal Server Error" }, { status: 500 });
  }
}
