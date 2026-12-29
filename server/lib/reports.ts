import mongoose from "mongoose";
import Booking from "@/server/models/Booking.model";
import Event from "@/server/models/Event.model";
import { EventTicketPurchase } from "@/server/models/EventTicketPurchase.model";
import { Service } from "@/server/models/Service.model";
import { Employee } from "@/server/models/Employee.model";
import { Deal } from "@/server/models/DealSchema.model";
import { Redemption } from "@/server/models/CouponCodeRedemtion.model";
import { Review } from "@/server/models/Review.model";
import Favorite from "@/server/models/Favroite.model";
import BusinessStat from "@/server/models/BusinessStat.model";
import { addDays, auTimeZone, dayStart, localDate } from "./feedTime";
import { feePercentFor } from "./payouts";

// A business's reports for the app: KPIs (with the change on the period
// before), a chart and breakdown lists per tab, over today, 7 days, 30 days
// or this year, in the business's time zone.

export const REPORT_RANGES = ["today", "7d", "30d", "year"] as const;
export type ReportRange = (typeof REPORT_RANGES)[number];
export const REPORT_TABS = ["Overview", "Sales", "Bookings", "Team", "Deals", "Reviews", "Page"] as const;
export type ReportTab = (typeof REPORT_TABS)[number];

const DEAD = ["cancelled", "no_show", "refunded"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

type Bucket = { label: string; full: string; from: Date; to: Date };
type Period = { from: Date; to: Date; buckets: Bucket[]; prev: { from: Date; to: Date } };

const money = (v: number) => `A$${(Math.round(v * 100) / 100).toLocaleString("en-AU", { minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
const count = (v: number) => Math.round(v).toLocaleString("en-AU");
const pctText = (v: number) => `${Math.round(v)}%`;
const hourLabel = (h: number) => (h === 0 ? "12a" : h < 12 ? `${h}${h === 6 || h === 9 ? "a" : ""}` : h === 12 ? "12p" : `${h - 12}`);
const hourFull = (h: number) => `${h % 12 || 12} ${h < 12 ? "am" : "pm"}`;

/** The range's span and chart buckets, plus the same span before it. */
export function periodOf(range: ReportRange, now: Date, tz: string): Period {
  const today = localDate(now, tz);
  const buckets: Bucket[] = [];
  let from: Date;
  let to: Date;
  if (range === "today") {
    from = dayStart(today, tz);
    to = dayStart(addDays(today, 1), tz);
    for (let h = 0; h < 24; h++) {
      const a = new Date(from.getTime() + h * 3_600_000);
      buckets.push({ label: hourLabel(h), full: hourFull(h), from: a, to: new Date(a.getTime() + 3_600_000) });
    }
  } else if (range === "7d") {
    from = dayStart(addDays(today, -6), tz);
    to = dayStart(addDays(today, 1), tz);
    for (let i = 6; i >= 0; i--) {
      const d = addDays(today, -i);
      const [y, m, dd] = d.split("-").map(Number);
      const dow = DOW[new Date(Date.UTC(y, m - 1, dd)).getUTCDay()];
      buckets.push({ label: dow, full: `${dow} ${dd} ${MONTHS[m - 1].slice(0, 3)}`, from: dayStart(d, tz), to: dayStart(addDays(d, 1), tz) });
    }
  } else if (range === "30d") {
    from = dayStart(addDays(today, -29), tz);
    to = dayStart(addDays(today, 1), tz);
    for (let i = 0; i < 5; i++) {
      const a = addDays(today, -29 + i * 6);
      const [, m, dd] = a.split("-").map(Number);
      buckets.push({ label: `Wk ${i + 1}`, full: `Week of ${dd} ${MONTHS[m - 1].slice(0, 3)}`, from: dayStart(a, tz), to: dayStart(addDays(a, 6), tz) });
    }
  } else {
    const y = Number(today.slice(0, 4));
    from = dayStart(`${y}-01-01`, tz);
    to = dayStart(`${y + 1}-01-01`, tz);
    for (let m = 0; m < 12; m++) {
      const a = `${y}-${String(m + 1).padStart(2, "0")}-01`;
      const b = m === 11 ? `${y + 1}-01-01` : `${y}-${String(m + 2).padStart(2, "0")}-01`;
      buckets.push({ label: MONTHS[m][0], full: MONTHS[m], from: dayStart(a, tz), to: dayStart(b, tz) });
    }
  }
  const span = to.getTime() - from.getTime();
  return { from, to, buckets, prev: { from: new Date(from.getTime() - span), to: from } };
}

type Kpi = { label: string; value: number; text: string; delta_pct: number | null; up: boolean };
const kpi = (label: string, value: number, before: number | null, fmt: (v: number) => string): Kpi => {
  const delta = before == null ? null : before === 0 ? (value === 0 ? 0 : null) : Math.round(((value - before) / Math.abs(before)) * 100);
  return { label, value, text: fmt(value), delta_pct: delta, up: delta == null ? value >= 0 : delta >= 0 };
};
type Row = { k: string; sub: string; v: string; pct: number };
const list = (title: string, note: string, rows: [string, string, string, number][]) => {
  const max = Math.max(1, ...rows.map((r) => r[3]));
  return { title, note, rows: rows.map(([k, sub, v, w]): Row => ({ k, sub, v, pct: Math.max(3, Math.round((w / max) * 100)) })) };
};
const inRange = (at: unknown, a: Date, b: Date) => {
  const t = new Date(at as any).getTime();
  return t >= a.getTime() && t < b.getTime();
};
const sum = <T>(xs: T[], f: (x: T) => number) => xs.reduce((n, x) => n + (f(x) || 0), 0);

/** What a booking brought in: paid in the app (after the deal), or its price at the venue once it happened. */
function bookingSale(b: any): { app: number; venue: number } {
  if (b.payment) {
    const kept = Math.max(0, (b.payment.pay_now ?? 0) - (b.payment.refunded_amount ?? 0) - (b.payment.points_returned ?? 0) / 100);
    const venue = ["completed", "arrived"].includes(b.status) ? b.payment.due_at_venue ?? 0 : 0;
    return { app: ["paid", "partially_refunded", "refunded"].includes(b.payment_status) ? kept : 0, venue };
  }
  return { app: 0, venue: ["completed", "arrived"].includes(b.status) ? b.total_price || 0 : 0 };
}

export async function buildReport(business: any, tab: ReportTab, range: ReportRange, now = new Date()) {
  const id = String(business._id);
  const tz = auTimeZone(business.latitude, business.longitude) ?? "Australia/Sydney";
  const P = periodOf(range, now, tz);
  const all = { from: P.prev.from, to: P.to };
  const takesBookings = business.booking_model !== "listed";
  const nameSlug = String(business.business_name ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const reviewKeys = [id, business.slug, nameSlug].filter(Boolean);

  const [bookings, events, stats, dealsOf, favs] = await Promise.all([
    Booking.find({ business_id: id, $or: [{ start_time: { $gte: all.from, $lt: all.to } }, { created_at: { $gte: all.from, $lt: all.to } }] }).limit(20000).lean<any[]>(),
    Event.find({ user: id }).select("_id title").limit(2000).lean<any[]>(),
    BusinessStat.find({ business_id: id, date: { $gte: localDate(all.from, "Australia/Sydney"), $lte: localDate(new Date(all.to.getTime() - 1), "Australia/Sydney") } }).lean<any[]>(),
    Deal.find({ user: id }).select("_id title").lean<any[]>(),
    Favorite.find({ item_type: "User", item_id: new mongoose.Types.ObjectId(id), createdAt: { $gte: all.from, $lt: all.to } }).select("createdAt").lean<any[]>(),
  ]);
  const [sales, claims, reviews, allReviews] = await Promise.all([
    events.length ? EventTicketPurchase.find({ event: { $in: events.map((e) => e._id) }, status: { $ne: "refunded" }, createdAt: { $gte: all.from, $lt: all.to } }).lean<any[]>() : [],
    dealsOf.length ? Redemption.find({ deal: { $in: dealsOf.map((d) => d._id) }, $or: [{ createdAt: { $gte: all.from, $lt: all.to } }, { verifiedAt: { $gte: all.from, $lt: all.to } }] }).lean<any[]>() : [],
    Review.find({ business_id: { $in: reviewKeys }, hidden: { $ne: true }, created_at: { $gte: all.from, $lt: all.to } }).lean<any[]>(),
    Review.find({ business_id: { $in: reviewKeys }, hidden: { $ne: true } }).select("rating").lean<any[]>(),
  ]);

  // ── measures over a span ──
  const ofSpan = (a: Date, b: Date) => {
    const bk = bookings.filter((x) => inRange(x.start_time, a, b));
    const paidIn = bookings.filter((x) => inRange(x.created_at, a, b));
    const tk = sales.filter((x) => inRange(x.createdAt, a, b));
    const st = stats.filter((x) => inRange(dayStart(x.date, "Australia/Sydney"), a, b));
    const c = (k: string) => sum(st, (x) => x.c?.[k] ?? 0);
    const appSales = sum(paidIn, (x) => bookingSale(x).app);
    const venueSales = sum(bk, (x) => bookingSale(x).venue);
    const ticketSales = sum(tk, (x) => Number(x.ticketTotal) || 0);
    const live = bk.filter((x) => !DEAD.includes(x.status));
    return {
      bk,
      live,
      tk,
      appSales,
      venueSales,
      ticketSales,
      sales: appSales + venueSales + ticketSales,
      refunds: sum(paidIn, (x) => (x.payment?.refunded_amount ?? 0) + (x.payment?.points_returned ?? 0) / 100),
      paidCount: paidIn.filter((x) => x.payment).length,
      completed: bk.filter((x) => x.status === "completed").length,
      cancelled: bk.filter((x) => x.status === "cancelled").length,
      noShows: bk.filter((x) => x.status === "no_show").length,
      hours: sum(live, (x) => (Number(x.duration) || 0) / 60),
      views: c("view"),
      website: c("website"),
      calls: c("call"),
      directions: c("directions"),
      bookTaps: c("book_tap"),
      saves: favs.filter((f) => inRange(f.createdAt, a, b)).length,
      claimed: claims.filter((x) => inRange(x.createdAt, a, b)).length,
      redeemed: claims.filter((x) => x.status === "verified" && x.verifiedAt && inRange(x.verifiedAt, a, b)).length,
      dealSales: sum(paidIn.filter((x) => x.payment?.promo_code), (x) => bookingSale(x).app),
      discount: sum(paidIn, (x) => x.payment?.promo_discount ?? 0),
      reviews: reviews.filter((x) => inRange(x.created_at, a, b)),
    };
  };
  const cur = ofSpan(P.from, P.to);
  const prev = ofSpan(P.prev.from, P.prev.to);
  const newClients = async (a: Date, b: Date) => {
    const ids = [...new Set(bookings.filter((x) => inRange(x.start_time, a, b) && !x.client).map((x) => String(x.user_id)))];
    if (!ids.length) return 0;
    const earlier = await Booking.distinct("user_id", { business_id: id, user_id: { $in: ids.map((x) => new mongoose.Types.ObjectId(x)) }, start_time: { $lt: a } });
    return ids.length - earlier.length;
  };
  const avgRating = allReviews.length ? Math.round((sum(allReviews, (r) => r.rating) / allReviews.length) * 10) / 10 : 0;

  // ── chart ──
  const chartOf = (title: string, fmt: (v: number) => string, value: (a: Date, b: Date) => number) => {
    const bars = P.buckets.map((bu) => {
      const v = value(bu.from, bu.to);
      return { label: bu.label, full: bu.full, value: Math.round(v * 100) / 100, text: fmt(v) };
    });
    return { title, total: fmt(sum(bars, (x) => x.value)), bars };
  };
  const salesIn = (a: Date, b: Date) => ofSpan(a, b).sales;
  const unit = (u: string) => (v: number) => `${count(v)} ${u}`;
  const viewsIn = (a: Date, b: Date) =>
    range === "today"
      ? sum(stats.filter((x) => x.date === localDate(a, "Australia/Sydney")), (x) => x.h?.[Number(new Intl.DateTimeFormat("en-AU", { timeZone: "Australia/Sydney", hour: "numeric", hourCycle: "h23" }).format(a))] ?? 0)
      : ofSpan(a, b).views;

  // ── lists ──
  const services = new Map((await Service.find({ business_id: id }).select("name title").lean<any[]>()).map((s) => [String(s._id), s.title || s.name]));
  const byService = new Map<string, { n: number; sales: number }>();
  for (const b of cur.live) {
    const k = services.get(String(b.service_id)) ?? "Other";
    const e = byService.get(k) ?? { n: 0, sales: 0 };
    const s = bookingSale(b);
    byService.set(k, { n: e.n + 1, sales: e.sales + s.app + s.venue });
  }
  const topServices = list("Top services", "by sales", [...byService.entries()].sort((a, b) => b[1].sales - a[1].sales || b[1].n - a[1].n).slice(0, 5).map(([k, v]) => [k, `${count(v.n)} booked`, money(v.sales), v.sales || v.n]));
  const srcNames: Record<string, string> = { explore: "Explore feed", ask: "Ask WHA", deals: "Deals", search: "Search", saved: "Saved", link: "Shared links", other: "Other" };
  const srcTotals = new Map<string, number>();
  for (const s of stats.filter((x) => inRange(dayStart(x.date, "Australia/Sydney"), P.from, P.to))) for (const [k, v] of Object.entries(s.src ?? {})) srcTotals.set(k, (srcTotals.get(k) ?? 0) + Number(v));
  const srcTotal = sum([...srcTotals.values()], (v) => v) || 1;
  const sources = list("Where views came from", "", [...srcTotals.entries()].sort((a, b) => b[1] - a[1]).map(([k, v]) => [srcNames[k] ?? k, "", pctText((v / srcTotal) * 100), v]));

  let kpis: Kpi[] = [];
  let chart;
  let lists: ReturnType<typeof list>[] = [];
  const listed = !takesBookings;

  switch (tab) {
    case "Sales": {
      // The business's fee rate today (its special rate if it has one), the
      // same rate its next payout uses.
      const feePercent = await feePercentFor(id, now);
      kpis = [
        kpi("Total sales", cur.sales, prev.sales, money),
        kpi("After WHA fees", cur.sales - (cur.appSales + cur.ticketSales) * (feePercent / 100), prev.sales - (prev.appSales + prev.ticketSales) * (feePercent / 100), money),
        kpi("Avg booking", cur.live.length ? (cur.appSales + cur.venueSales) / Math.max(1, cur.live.length) : 0, prev.live.length ? (prev.appSales + prev.venueSales) / Math.max(1, prev.live.length) : 0, money),
        kpi("Refunds", cur.refunds, prev.refunds, money),
      ];
      chart = chartOf("Sales", money, salesIn);
      const paidCard = sum(bookings.filter((x) => inRange(x.created_at, P.from, P.to) && x.payment), (x) => x.payment.amount_paid ?? 0);
      const paidPoints = sum(bookings.filter((x) => inRange(x.created_at, P.from, P.to) && x.payment), (x) => (x.payment.points_used ?? 0) / 100);
      const how = paidCard + paidPoints + cur.venueSales || 1;
      lists = [
        list("Sales by type", "", [["Services in the app", "", money(cur.appSales), cur.appSales], ["Paid at the venue", "", money(cur.venueSales), cur.venueSales], ["Event tickets", "", money(cur.ticketSales), cur.ticketSales]]),
        list("How customers paid", "", [["Card in app", "", pctText((paidCard / how) * 100), paidCard], ["WHA points", "", pctText((paidPoints / how) * 100), paidPoints], ["At the venue", "", pctText((cur.venueSales / how) * 100), cur.venueSales]]),
      ];
      break;
    }
    case "Bookings": {
      kpis = [
        kpi("Bookings", cur.live.length, prev.live.length, count),
        kpi("Completed", cur.completed, prev.completed, count),
        kpi("Cancelled", cur.cancelled, prev.cancelled, count),
        kpi("No-shows", cur.noShows, prev.noShows, count),
      ];
      chart = chartOf("Bookings", unit("bookings"), (a, b) => ofSpan(a, b).live.length);
      const hourOf = (d: Date) => Number(new Intl.DateTimeFormat("en-AU", { timeZone: tz, hour: "numeric", hourCycle: "h23" }).format(d));
      const slots = [0, 0, 0, 0];
      for (const b of cur.live) {
        const h = hourOf(new Date(b.start_time));
        slots[h < 11 ? 0 : h < 14 ? 1 : h < 17 ? 2 : 3]++;
      }
      const tot = cur.live.length || 1;
      const src = { online: 0, walk_in: 0, phone: 0 } as Record<string, number>;
      for (const b of cur.live) src[b.source ?? "online"] = (src[b.source ?? "online"] ?? 0) + 1;
      lists = [
        list("Busiest times", "share of bookings", [["Before 11 am", "", pctText((slots[0] / tot) * 100), slots[0]], ["11 am – 2 pm", "", pctText((slots[1] / tot) * 100), slots[1]], ["2 – 5 pm", "", pctText((slots[2] / tot) * 100), slots[2]], ["After 5 pm", "", pctText((slots[3] / tot) * 100), slots[3]]]),
        list("How they booked", "", [["WHA app or website", "", pctText((src.online / tot) * 100), src.online], ["Walk-in (added by team)", "", pctText((src.walk_in / tot) * 100), src.walk_in], ["Phone", "", pctText((src.phone / tot) * 100), src.phone]]),
      ];
      break;
    }
    case "Team": {
      const emps = new Map((await Employee.find({ business_id: id }).select("full_name").lean<any[]>()).map((e) => [String(e._id), e.full_name]));
      const per = new Map<string, { n: number; hours: number; sales: number }>();
      for (const b of cur.live) {
        if (!b.employee_id) continue;
        const k = String(b.employee_id);
        const e = per.get(k) ?? { n: 0, hours: 0, sales: 0 };
        const s = bookingSale(b);
        per.set(k, { n: e.n + 1, hours: e.hours + (Number(b.duration) || 0) / 60, sales: e.sales + s.app + s.venue });
      }
      const withTeam = (s: typeof cur) => s.live.filter((b) => b.employee_id);
      kpis = [
        kpi("Team bookings", withTeam(cur).length, withTeam(prev).length, count),
        kpi("Booked hours", Math.round(sum(withTeam(cur), (b) => (Number(b.duration) || 0) / 60)), Math.round(sum(withTeam(prev), (b) => (Number(b.duration) || 0) / 60)), count),
        kpi("Team members", emps.size, null, count),
        kpi("Per member", emps.size ? withTeam(cur).length / emps.size : 0, emps.size ? withTeam(prev).length / emps.size : 0, (v) => (Math.round(v * 10) / 10).toString()),
      ];
      chart = chartOf("Team bookings", unit("bookings"), (a, b) => withTeam(ofSpan(a, b)).length);
      lists = [list("Sales by team member", "", [...per.entries()].sort((a, b) => b[1].sales - a[1].sales).map(([k, v]) => [emps.get(k) ?? "Team member", `${count(v.n)} bookings · ${Math.round(v.hours)} hrs`, money(v.sales), v.sales || v.n]))];
      break;
    }
    case "Deals": {
      kpis = [
        kpi("Claimed", cur.claimed, prev.claimed, count),
        kpi("Redeemed", cur.redeemed, prev.redeemed, count),
        kpi("Sales from deals", cur.dealSales, prev.dealSales, money),
        kpi("Discount given", cur.discount, prev.discount, money),
      ];
      chart = chartOf("Deals redeemed", unit("redeemed"), (a, b) => ofSpan(a, b).redeemed);
      const titles = new Map(dealsOf.map((dd) => [String(dd._id), dd.title]));
      const per = new Map<string, { c: number; r: number }>();
      for (const x of claims) {
        const k = String(x.deal);
        const e = per.get(k) ?? { c: 0, r: 0 };
        per.set(k, { c: e.c + (inRange(x.createdAt, P.from, P.to) ? 1 : 0), r: e.r + (x.status === "verified" && x.verifiedAt && inRange(x.verifiedAt, P.from, P.to) ? 1 : 0) });
      }
      lists = [list("Redeemed by deal", "", [...per.entries()].sort((a, b) => b[1].r - a[1].r).map(([k, v]) => [titles.get(k) ?? "Deal", `${count(v.c)} claimed`, count(v.r), v.r]))];
      break;
    }
    case "Reviews": {
      const fives = (rs: any[]) => (rs.length ? (rs.filter((r) => r.rating === 5).length / rs.length) * 100 : 0);
      const replied = (rs: any[]) => (rs.length ? (rs.filter((r) => (r.replies ?? []).length).length / rs.length) * 100 : 0);
      kpis = [
        kpi("Average", avgRating, null, (v) => (v ? `${v.toFixed(1)} ★` : "—")),
        kpi("New reviews", cur.reviews.length, prev.reviews.length, count),
        kpi("Replied", replied(cur.reviews), replied(prev.reviews), pctText),
        kpi("5-star share", fives(cur.reviews), fives(prev.reviews), pctText),
      ];
      chart = chartOf("New reviews", unit("reviews"), (a, b) => ofSpan(a, b).reviews.length);
      const n = allReviews.length || 1;
      lists = [list("Rating breakdown", `${count(allReviews.length)} reviews`, [5, 4, 3, 2, 1].map((s) => {
        const k = allReviews.filter((r) => r.rating === s).length;
        return [`${s} star${s === 1 ? "" : "s"}`, "", pctText((k / n) * 100), k] as [string, string, string, number];
      }))];
      break;
    }
    case "Page": {
      const act = listed ? "website" : "bookTaps";
      kpis = [
        kpi("Page views", cur.views, prev.views, count),
        kpi("Saves", cur.saves, prev.saves, count),
        kpi(listed ? "Website taps" : "Book taps", cur[act], prev[act], count),
        kpi("Calls", cur.calls, prev.calls, count),
      ];
      chart = chartOf("Page views", unit("views"), viewsIn);
      const v = cur.views || 1;
      lists = [
        sources,
        list("What people did", "of page views", [
          ["Saved", "", pctText((cur.saves / v) * 100), cur.saves],
          [listed ? "Tapped website" : "Started a booking", "", pctText((cur[act] / v) * 100), cur[act]],
          ["Called", "", pctText((cur.calls / v) * 100), cur.calls],
          ["Got directions", "", pctText((cur.directions / v) * 100), cur.directions],
        ]),
      ];
      break;
    }
    default: {
      if (listed) {
        kpis = [
          kpi("Page views", cur.views, prev.views, count),
          kpi("Website taps", cur.website, prev.website, count),
          kpi("Calls", cur.calls, prev.calls, count),
          kpi("Deals redeemed", cur.redeemed, prev.redeemed, count),
        ];
        chart = chartOf("Page views", unit("views"), viewsIn);
        lists = [sources];
      } else {
        kpis = [
          kpi("Sales", cur.sales, prev.sales, money),
          kpi("Bookings", cur.live.length, prev.live.length, count),
          kpi("New clients", await newClients(P.from, P.to), await newClients(P.prev.from, P.prev.to), count),
          kpi("Avg rating", avgRating, null, (x) => (x ? `${x.toFixed(1)} ★` : "—")),
        ];
        chart = chartOf("Sales", money, salesIn);
        lists = [topServices];
      }
    }
  }
  return {
    tab,
    range,
    timezone: tz,
    from: P.from.toISOString(),
    to: P.to.toISOString(),
    tabs: listed ? ["Overview", "Page", "Deals", "Reviews"] : [...REPORT_TABS],
    kpis,
    chart,
    lists,
  };
}
