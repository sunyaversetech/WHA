import { NextRequest, NextResponse } from "next/server";
import mongoose from "mongoose";
import { connectToDb } from "@/lib/db";
import logger from "@/lib/logger";
import { requireSuperAdmin } from "@/server/lib/superAdminAuth";
import { bookingRef } from "@/server/lib/bookingTerms";
import { auTimeZone, eventWindow } from "@/server/lib/feedTime";
import Booking from "@/server/models/Booking.model";
import { EventTicketPurchase } from "@/server/models/EventTicketPurchase.model";
import { Redemption } from "@/server/models/CouponCodeRedemtion.model";
import Business from "@/server/models/Business.model";
import User from "@/server/models/Auth.model";
import { Service } from "@/server/models/Service.model";
import Event from "@/server/models/Event.model";
import { Deal } from "@/server/models/DealSchema.model";
import type { AdminOrder, AdminOrdersResponse, OrderFilter } from "@/components/SuperAdmin/Bookings/types";

// Read-only list for the console's "Bookings & orders": service bookings,
// event ticket purchases and deal redemptions across every business.
// GET ?type=all|services|tickets|deals&search=&page=&per_page=

const FILTERS: OrderFilter[] = ["all", "services", "tickets", "deals"];
const MAX_PER_PAGE = 50;
// "All" re-reads every earlier page from each source (see below), so paging stops here.
const MAX_PAGE = 200;
// How many customers or businesses a search term may match.
const MATCH_CAP = 500;
const TZ = "Australia/Sydney";

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const whole = (raw: string | null, fallback: number, max: number) => {
  const n = parseInt(raw ?? "", 10);
  return Number.isFinite(n) && n >= 1 ? Math.min(n, max) : fallback;
};
const iso = (d: unknown) => new Date(d as string | Date).toISOString();
const money = (v: unknown) => Math.round((Number(v) || 0) * 100) / 100;
const isOid = (v: unknown) => /^[a-f0-9]{24}$/i.test(String(v));

/** Mongo filters for the three collections for a search term (empty: everything). */
async function searchFilters(search: string) {
  if (!search) return { booking: {}, ticket: {}, deal: {} };
  const rx = new RegExp(esc(search), "i");
  const [users, businesses] = await Promise.all([
    User.find({ $or: [{ name: rx }, { first_name: rx }, { last_name: rx }, { email: rx }] })
      .select("_id")
      .limit(MATCH_CAP)
      .lean<any[]>(),
    Business.find({ business_name: rx }).select("_id").limit(MATCH_CAP).lean<any[]>(),
  ]);
  const userIds = users.map((u) => u._id);
  const bizIds = businesses.map((b) => b._id);
  const byId = isOid(search) ? [{ _id: new mongoose.Types.ObjectId(search) }] : [];
  // A booking reference (WHA-1A2B3C) is the end of the booking's id.
  const tail = search.replace(/^WHA-/i, "");
  const byRef = /^[a-f0-9]{6,23}$/i.test(tail)
    ? [{ $expr: { $regexMatch: { input: { $toString: "$_id" }, regex: `${tail}$`, options: "i" } } }]
    : [];
  return {
    booking: {
      $or: [
        { user_id: { $in: userIds } },
        // Booking.business_id is a string, not an ObjectId.
        { business_id: { $in: bizIds.map(String) } },
        { "client.name": rx },
        { "client.email": rx },
        ...byId,
        ...byRef,
      ],
    },
    ticket: { $or: [{ user: { $in: userIds } }, { business: { $in: bizIds } }, { invoiceNumber: rx }, { uniqueKeys: rx }, ...byId] },
    deal: { $or: [{ user: { $in: userIds } }, { business: { $in: bizIds } }, { uniqueKeys: rx }, ...byId] },
  };
}

type Raw = { type: AdminOrder["type"]; at: number; doc: any };

export async function GET(req: NextRequest) {
  const auth = await requireSuperAdmin();
  if (!auth.ok) return auth.response;

  const q = req.nextUrl.searchParams;
  const typeParam = q.get("type") as OrderFilter | null;
  const type: OrderFilter = typeParam && FILTERS.includes(typeParam) ? typeParam : "all";
  const search = (q.get("search") ?? "").trim().slice(0, 80);
  const page = whole(q.get("page"), 1, MAX_PAGE);
  const perPage = whole(q.get("per_page"), 25, MAX_PER_PAGE);

  try {
    await connectToDb();
    const f = await searchFilters(search);

    // One type pages in the database. "All" merges three collections, so it
    // reads the newest page × per_page rows of each, merges and slices. That
    // is correct but costs more the deeper the page (hence MAX_PAGE); a shared
    // orders collection or a $unionWith pipeline would be the next step.
    const all = type === "all";
    const skip = all ? 0 : (page - 1) * perPage;
    const take = all ? page * perPage : perPage;
    const none = Promise.resolve([] as any[]);

    const [bookings, tickets, deals, nBookings, nTickets, nDeals] = await Promise.all([
      all || type === "services"
        ? Booking.find(f.booking)
            .select("business_id user_id service_id start_time total_price payment_status status client payment.amount_paid payment.refunded_amount created_at")
            .sort({ created_at: -1, _id: -1 })
            .skip(skip)
            .limit(take)
            .lean<any[]>()
        : none,
      all || type === "tickets"
        ? EventTicketPurchase.find(f.ticket)
            .select("event user business invoiceNumber items.quantity totalAmount refund_amount status createdAt")
            .sort({ createdAt: -1, _id: -1 })
            .skip(skip)
            .limit(take)
            .lean<any[]>()
        : none,
      all || type === "deals"
        ? Redemption.find(f.deal)
            .select("deal user business uniqueKeys status paymentIntentId createdAt")
            .sort({ createdAt: -1, _id: -1 })
            .skip(skip)
            .limit(take)
            .lean<any[]>()
        : none,
      Booking.countDocuments(f.booking),
      EventTicketPurchase.countDocuments(f.ticket),
      Redemption.countDocuments(f.deal),
    ]);

    let raw: Raw[] = [
      ...bookings.map((doc): Raw => ({ type: "service", at: +new Date(doc.created_at), doc })),
      ...tickets.map((doc): Raw => ({ type: "ticket", at: +new Date(doc.createdAt), doc })),
      ...deals.map((doc): Raw => ({ type: "deal", at: +new Date(doc.createdAt), doc })),
    ];
    if (all) {
      raw.sort((a, b) => b.at - a.at || String(b.doc._id).localeCompare(String(a.doc._id)));
      raw = raw.slice((page - 1) * perPage, page * perPage);
    }

    // Batch-load what the page's rows point at (no per-row lookups).
    const ids = (pick: (r: Raw) => unknown) => [...new Set(raw.map(pick).filter(isOid).map(String))];
    const userIds = ids((r) => (r.type === "service" ? r.doc.user_id : r.doc.user));
    const bizIds = ids((r) => (r.type === "service" ? r.doc.business_id : r.doc.business));
    const serviceIds = ids((r) => (r.type === "service" ? r.doc.service_id : null));
    const eventIds = ids((r) => (r.type === "ticket" ? r.doc.event : null));
    const dealIds = ids((r) => (r.type === "deal" ? r.doc.deal : null));
    const load = (model: any, list: string[], fields: string): Promise<any[]> =>
      list.length ? model.find({ _id: { $in: list } }).select(fields).lean() : Promise.resolve([]);
    const [users, businesses, services, events, dealDocs] = await Promise.all([
      load(User, userIds, "name first_name last_name email"),
      load(Business, bizIds, "business_name slug"),
      load(Service, serviceIds, "name title"),
      load(Event, eventIds, "title dateRange date startTime endTime latitude longitude"),
      load(Deal, dealIds, "title"),
    ]);
    const byId = (docs: any[]) => new Map(docs.map((d) => [String(d._id), d]));
    const userOf = byId(users);
    const bizOf = byId(businesses);
    const serviceOf = byId(services);
    const eventOf = byId(events);
    const dealOf = byId(dealDocs);

    const customer = (id: unknown): AdminOrder["customer"] => {
      const u = userOf.get(String(id));
      if (!u) return null;
      return { name: u.name || [u.first_name, u.last_name].filter(Boolean).join(" ") || null, email: u.email ?? null };
    };
    const business = (id: unknown): AdminOrder["business"] => {
      const b = bizOf.get(String(id));
      return b ? { id: String(b._id), name: b.business_name, slug: b.slug ?? null } : null;
    };

    const data = raw.map(({ type: t, doc }): AdminOrder => {
      const id = String(doc._id);
      if (t === "service") {
        const s = serviceOf.get(String(doc.service_id));
        // A walk-in's user_id matches no account; the business typed the client in.
        const walkIn = doc.client?.name || doc.client?.email ? { name: doc.client.name ?? null, email: doc.client.email ?? null } : null;
        return {
          id,
          reference: bookingRef(id),
          type: t,
          customer: customer(doc.user_id) ?? walkIn,
          business: business(doc.business_id),
          title: s ? s.title || s.name : null,
          when: iso(doc.start_time),
          when_kind: "appointment",
          created_at: iso(doc.created_at),
          quantity: null,
          amount: {
            total: money(doc.total_price),
            // Only an in-app checkout records what was charged (Booking.payment, A$).
            paid: doc.payment ? money(doc.payment.amount_paid) : null,
            refunded: money(doc.payment?.refunded_amount),
          },
          status: doc.status,
          payment_status: doc.payment_status ?? null,
        };
      }
      if (t === "ticket") {
        const e = eventOf.get(String(doc.event));
        const start = e ? eventWindow(e, auTimeZone(e.latitude, e.longitude) ?? TZ)?.start : null;
        return {
          id,
          reference: doc.invoiceNumber,
          type: t,
          customer: customer(doc.user),
          business: business(doc.business),
          title: e?.title ?? null,
          when: iso(start ?? doc.createdAt),
          when_kind: start ? "event" : "created",
          created_at: iso(doc.createdAt),
          quantity: (doc.items ?? []).reduce((n: number, i: any) => n + (Number(i.quantity) || 0), 0),
          // totalAmount is the card charge in A$ (paymentIntent.amount / 100).
          amount: { total: money(doc.totalAmount), paid: money(doc.totalAmount), refunded: money(doc.refund_amount) },
          status: doc.status,
          payment_status: null,
        };
      }
      return {
        id,
        reference: doc.uniqueKeys?.[0] ?? id.slice(-6).toUpperCase(),
        type: t,
        customer: customer(doc.user),
        business: business(doc.business),
        title: dealOf.get(String(doc.deal))?.title ?? null,
        when: iso(doc.createdAt),
        when_kind: "created",
        created_at: iso(doc.createdAt),
        quantity: doc.uniqueKeys?.length ?? 0,
        // A bought deal keeps its payment intent but not the amount, and the
        // deal's price may have changed since, so no figure is given.
        amount: { total: null, paid: doc.paymentIntentId ? null : 0, refunded: 0 },
        status: doc.status,
        payment_status: null,
      };
    });

    const counts = { all: nBookings + nTickets + nDeals, services: nBookings, tickets: nTickets, deals: nDeals };
    const total = counts[type];
    const body: AdminOrdersResponse = { data, counts, page, per_page: perPage, total, total_pages: Math.max(1, Math.ceil(total / perPage)) };
    return NextResponse.json(body);
  } catch (err) {
    logger.error({ err }, "Failed to list bookings and orders for the admin console");
    return NextResponse.json({ error: "Couldn't load bookings and orders" }, { status: 500 });
  }
}
