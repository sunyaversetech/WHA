import crypto from "crypto";
import mongoose from "mongoose";
import { connectToDb } from "@/lib/db";
import Event from "@/server/models/Event.model";
import { TicketHold } from "@/server/models/TicketHold.model";
import {
  releaseExpiredHolds,
  releaseHoldByPaymentIntent,
} from "@/server/lib/ticketHold";
import { getStripe } from "@/server/lib/stripeClient";
import { attachTicketPoints, holdPoints, pointsSummary, releaseTicketPoints } from "@/server/lib/points";

// Extracted verbatim from app/actions/eventTicketStripe.tsx's getEventTicketPaymentIntent
// Server Action, which now calls this instead of inlining its own copy — so the web
// checkout flow (Server Action) and the new mobile POST /api/mobile/v1/event/ticket/price
// route price a cart identically, with no duplicated business logic. Validation order
// and error messages are unchanged from what was there before.

// The shared client: same key and API version as before (2024-06-20 is also
// this Stripe library's own default), and tests can point it at a stand-in.
const stripe = { get paymentIntents() { return getStripe().paymentIntents; } };

export const SERVICE_FEE_PER_TICKET = 2.0;
export const SURCHARGE_PERCENT = 0.025;

export type CartItemInput = { optionId: string; quantity: number };

export type PricedItem = {
  optionId: string;
  name: string;
  quantity: number;
  unitPrice: number;
  originalPrice: number;
  discounted: boolean;
};

export type EventTicketPricing = {
  clientSecret: string;
  paymentIntentId: string;
  invoiceNumber: string;
  items: PricedItem[];
  ticketTotal: number;
  serviceFee: number;
  surcharge: number;
  totalToPay: number;
  promoApplied: boolean;
  /** App only: reward points taking money off (100 = A$1); totalToPay is after them. */
  pointsUsed?: number;
  pointsValue?: number;
};

/** App only: pay part of the order with the signed-in buyer's reward points. */
export type TicketPointsOption = { userId: string; use: boolean };

const MIN_CHARGE_CENTS = 50;

function generateInvoiceNumber() {
  const ts = Date.now().toString(36).toUpperCase();
  const rand = crypto.randomBytes(3).toString("hex").toUpperCase();
  return `INV-${ts}-${rand}`;
}

export async function priceEventTickets(
  eventId: string,
  cartItems: CartItemInput[],
  promoCode?: string,
  existingInvoiceNumber?: string,
  previousPaymentIntentId?: string,
  callerUserId?: string | null,
  points?: TicketPointsOption,
): Promise<EventTicketPricing> {
  try {
    await connectToDb();

    // Re-pricing (e.g. applying a promo code) replaces a previous checkout
    // attempt with a fresh PaymentIntent. Ownership must be verified BEFORE
    // touching anything: previousPaymentIntentId is caller-supplied, so without
    // this check anyone could pass someone else's paymentIntentId and free up
    // (or, worse, appear to release) inventory that wasn't theirs to release —
    // same rule POST /api/event/ticket/hold/release already enforces. A hold
    // with no `user` (a guest checkout) has no identity to check against, so —
    // exactly like hold/release — anyone holding that paymentIntentId (an
    // effectively unguessable Stripe id) may act on it.
    let previousHold: Awaited<ReturnType<typeof TicketHold.findOne>> | null = null;
    if (previousPaymentIntentId) {
      previousHold = await TicketHold.findOne({
        paymentIntentId: previousPaymentIntentId,
      });
      if (
        previousHold?.user &&
        previousHold.user.toString() !== callerUserId
      ) {
        throw new Error("This checkout session does not belong to you");
      }
    }
    // Do NOT release the previous hold or cancel its PaymentIntent yet — if
    // pricing fails below (sold out, invalid promo, etc.) the caller should
    // still have their original hold intact rather than losing it for nothing.
    await releaseExpiredHolds(eventId);

    const event = await Event.findById(eventId);
    if (!event) throw new Error("Event not found");
    // Set by the organiser in the app.
    if (event.cancelled_at) throw new Error("This event has been cancelled");
    if (event.sales_paused) throw new Error("Ticket sales for this event are paused");
    if (event.price_category !== "paid") {
      throw new Error("This event is not a paid event");
    }
    if (!cartItems || cartItems.length === 0) {
      throw new Error("Select at least one ticket");
    }

    const today = new Date().toISOString().split("T")[0];
    const normalizedPromo = promoCode?.trim().toLowerCase() || "";

    const totalQuantity = cartItems.reduce((sum, c) => sum + c.quantity, 0);
    const maxPerRequest = event.max_tickets_per_request || 10;
    if (totalQuantity > maxPerRequest) {
      throw new Error(
        `You can book a maximum of ${maxPerRequest} tickets per request`,
      );
    }

    let discountPercent = 0;
    let promo: any = null;
    if (normalizedPromo) {
      promo = (event.promo_codes || []).find(
        (p: any) => p.code && p.code.trim().toLowerCase() === normalizedPromo,
      );
      if (!promo) {
        throw new Error("Promo code is not valid");
      }
      if (promo.limit != null && (promo.used || 0) >= promo.limit) {
        throw new Error("Promo code usage limit has been reached");
      }
      discountPercent = promo.discount_percentage || 0;
    }
    const promoEntered = normalizedPromo.length > 0;

    const items: PricedItem[] = cartItems.map(({ optionId, quantity }) => {
      if (quantity < 1) throw new Error("Quantity must be at least 1");

      const option = event.options?.id(optionId);
      if (!option) throw new Error("Ticket option not found");

      if (option.release_date && option.release_date > today) {
        throw new Error(`${option.name} is not released yet`);
      }
      if (option.close_date && option.close_date < today) {
        throw new Error(`${option.name} is no longer available`);
      }

      const remaining =
        option.capacity != null
          ? option.capacity - (option.sold || 0) - (option.held || 0)
          : null;
      if (remaining !== null && quantity > remaining) {
        throw new Error(
          remaining > 0
            ? `Only ${remaining} ${option.name} ticket(s) available right now`
            : `${option.name} tickets are not available right now`,
        );
      }

      // A promo code with no applicable_options discounts every ticket type;
      // otherwise it only discounts the ticket types it was assigned to.
      const appliesHere =
        promoEntered &&
        (!promo.applicable_options?.length ||
          promo.applicable_options.includes(option.name));

      const originalPrice = option.price || 0;
      const unitPrice = appliesHere
        ? originalPrice * (1 - discountPercent / 100)
        : originalPrice;

      return {
        optionId,
        name: option.name,
        quantity,
        unitPrice,
        originalPrice,
        discounted: appliesHere,
      };
    });

    // Reflects whether the promo actually discounted something in this cart,
    // not just whether a valid code was entered.
    const promoApplied = items.some((i) => i.discounted);

    const ticketTotal = items.reduce(
      (sum, item) => sum + item.unitPrice * item.quantity,
      0,
    );
    const serviceFee = totalQuantity * SERVICE_FEE_PER_TICKET;
    const orderTotal = ticketTotal + serviceFee;
    const surcharge = orderTotal * SURCHARGE_PERCENT;
    const totalToPay = orderTotal + surcharge;
    const fullCents = Math.round(totalToPay * 100);
    const invoiceNumber = existingInvoiceNumber || generateInvoiceNumber();

    // Points (app only; 1 point = 1 cent), leaving at least A$0.50 on the card.
    // The previous attempt's points are freed first so they count again.
    let pointsUsed = 0;
    let pointsEntryId: string | null = null;
    if (previousPaymentIntentId && points?.userId) await releaseTicketPoints(previousPaymentIntentId, null, points.userId);
    if (points?.use && mongoose.isValidObjectId(points.userId)) {
      const { balance } = await pointsSummary(points.userId);
      pointsUsed = Math.max(0, Math.min(balance, fullCents - MIN_CHARGE_CENTS));
      if (pointsUsed > 0) {
        pointsEntryId = await holdPoints(points.userId, pointsUsed, {
          title: `Used on ${event.title}`,
          sub: "Tickets",
          source_type: "ticket",
          source_id: `${invoiceNumber}:${crypto.randomBytes(4).toString("hex")}`,
        });
        if (!pointsEntryId) throw new Error("Your points balance changed. Try again.");
      }
    }
    const amountInCents = fullCents - pointsUsed;

    let paymentIntent;
    try {
      paymentIntent = await stripe.paymentIntents.create({
        amount: amountInCents,
        currency: "aud",
        metadata: {
          eventId,
          items: JSON.stringify(
            items.map((i) => ({ optionId: i.optionId, quantity: i.quantity })),
          ),
          promoCode: normalizedPromo,
          invoiceNumber,
          ...(pointsUsed > 0 ? { pointsUsed: String(pointsUsed), pointsEntryId: pointsEntryId! } : {}),
        },
      });
    } catch (err) {
      if (pointsEntryId) await releaseTicketPoints(null, pointsEntryId);
      throw err;
    }
    if (pointsEntryId) await attachTicketPoints(pointsEntryId, paymentIntent.id);

    // Only now that the new PaymentIntent genuinely exists: release the old
    // hold (freeing its reserved inventory) and cancel the old PaymentIntent in
    // Stripe so it can't be paid twice and doesn't linger as an abandoned
    // uncaptured intent. Best-effort — a PaymentIntent already in a terminal
    // state (canceled/succeeded) throws on cancel(), which is fine to ignore
    // here since the goal (it can't be paid) is already true either way.
    if (previousPaymentIntentId && previousHold) {
      await releaseHoldByPaymentIntent(previousPaymentIntentId);
      try {
        await stripe.paymentIntents.cancel(previousPaymentIntentId);
      } catch {
        // Already succeeded/canceled/doesn't accept cancellation — fine.
      }
    }

    return {
      clientSecret: paymentIntent.client_secret as string,
      paymentIntentId: paymentIntent.id,
      invoiceNumber,
      items,
      ticketTotal,
      serviceFee,
      surcharge,
      totalToPay: pointsUsed ? amountInCents / 100 : totalToPay,
      promoApplied,
      ...(points?.use ? { pointsUsed, pointsValue: pointsUsed / 100 } : {}),
    };
  } catch (error: any) {
    throw new Error(error.message);
  }
}
