import PosCardPayment from "@/server/models/PosCardPayment.model";
import PosReader from "@/server/models/PosReader.model";
import type { MemberRole } from "@/server/models/BusinessMember.model";
import { applyConnectAccount } from "./businessStripe";
import { getStripe, stripeConfigured } from "./stripeClient";
import { bad, fail, isId, text, type PosFail } from "./posCommon";
import { refreshPayment } from "./posCard";
import { isUnclear, onAccount, stripeSays, stripeTestMode } from "./posStripe";
import logger from "@/lib/logger";

// Setting up card readers. A reader belongs to the business's own Stripe
// account and to an address there (a Stripe "location").

const MAX_READERS = 20;

const readerItem = (r: any, status: string | null) => ({
  id: String(r._id),
  label: r.label as string,
  device_type: (r.device_type ?? "") as string,
  /** null: Stripe couldn't be asked. */
  online: status == null ? null : status === "online",
});
export type PosReaderItem = ReturnType<typeof readerItem>;

/** The business, with Stripe's latest word on whether it can take cards. */
async function withLatestAccount(business: any) {
  const account = business.payouts?.stripe_account_id;
  if (!account || business.payouts?.charges_enabled || !stripeConfigured()) return business;
  try {
    return await applyConnectAccount(business, await getStripe().accounts.retrieve(account));
  } catch (err) {
    logger.warn({ err, account }, "Could not check a Stripe account for card readers");
    return business;
  }
}

export async function listReaders(business: any, role: MemberRole) {
  const b = role === "staff" ? business : await withLatestAccount(business);
  const account = b.payouts?.stripe_account_id ?? null;
  const ready = !!account && !!b.payouts?.charges_enabled && stripeConfigured();
  const rows = ready ? await PosReader.find({ business_id: String(b._id), stripe_account_id: account, is_active: true }).sort({ created_at: 1 }).lean<any[]>() : [];
  let status: Map<string, string | null> | null = null;
  if (rows.length) {
    try {
      const live = await getStripe().terminal.readers.list({ limit: 100 }, onAccount(account));
      status = new Map(live.data.map((r) => [r.id, r.status ?? null]));
    } catch (err) {
      logger.warn({ err, account }, "Could not list card readers");
    }
  }
  return {
    /** The business's Stripe account can take card payments. */
    ready,
    connected: !!account,
    test_mode: stripeTestMode(),
    needs_address: !rows.length,
    items: rows.map((r) => readerItem(r, status ? status.get(r.stripe_reader_id) ?? "offline" : null)),
  };
}
export type PosReaders = Awaited<ReturnType<typeof listReaders>>;

const STATES = ["ACT", "NSW", "NT", "QLD", "SA", "TAS", "VIC", "WA"];

/** Add a reader: { registration_code, label, address? }. The address is asked for with the first one. */
export async function addReader(business: any, body: any): Promise<{ ok: true; reader: PosReaderItem } | PosFail> {
  const code = text(body?.registration_code, 80);
  const label = text(body?.label, 60);
  if (!code) return bad("registration_code", "Enter the code shown on the reader");
  if (!label) return bad("label", "Give the reader a name");
  const b = await withLatestAccount(business);
  const account = b.payouts?.stripe_account_id;
  if (!account || !b.payouts?.charges_enabled) return fail(409, "CARDS_NOT_SET_UP", "Finish setting up payouts with Stripe before adding a card reader.");
  const business_id = String(b._id);
  const mine = { business_id, stripe_account_id: account };
  if ((await PosReader.countDocuments({ ...mine, is_active: true })) >= MAX_READERS) return fail(409, "TOO_MANY_READERS", `You can have up to ${MAX_READERS} card readers`);

  const stripe = getStripe();
  try {
    let location = (await PosReader.findOne({ ...mine, is_active: true }).lean<any>())?.stripe_location_id as string | undefined;
    if (!location) {
      const a = body.address ?? {};
      const line1 = text(a.line1, 120);
      const city = text(a.city, 60);
      const state = text(a.state, 3).toUpperCase();
      const postal_code = text(a.postal_code, 4);
      if (!line1) return bad("line1", "Enter the street address");
      if (!city) return bad("city", "Enter the suburb or town");
      if (!STATES.includes(state)) return bad("state", "Choose a state");
      if (!/^\d{4}$/.test(postal_code)) return bad("postal_code", "Enter a 4-digit postcode");
      location = (await stripe.terminal.locations.create({ display_name: String(b.business_name).slice(0, 100), address: { line1, city, state, postal_code, country: "AU" } }, onAccount(account))).id;
    }
    const reader = await stripe.terminal.readers.create({ registration_code: code, label, location }, onAccount(account));
    const row = await PosReader.findOneAndUpdate(
      { stripe_reader_id: reader.id },
      { $set: { ...mine, stripe_location_id: location, label, device_type: reader.device_type, is_active: true } },
      { upsert: true, returnDocument: "after" },
    ).lean<any>();
    return { ok: true, reader: readerItem(row, reader.status ?? null) };
  } catch (err) {
    const message = stripeSays(err);
    if (isUnclear(err)) return fail(502, "STRIPE_UNREACHABLE", message);
    return fail(400, "READER_REFUSED", /registration code/i.test(message) ? "That code didn’t work. Get a new one from the reader’s settings and try again." : message, "registration_code");
  }
}

/** Take a reader off this register, and off the Stripe account so it can be set up again. */
export async function removeReader(business: any, id: string): Promise<{ ok: true; removed: true } | PosFail> {
  const reader = isId(id) ? await PosReader.findOne({ _id: id, business_id: String(business._id), is_active: true }).lean<any>() : null;
  if (!reader) return fail(404, "READER_NOT_FOUND", "Card reader not found");
  const open = await PosCardPayment.findOne({ stripe_reader_id: reader.stripe_reader_id, open: true }).lean<any>();
  if (open && ["waiting", "failed"].includes((await refreshPayment(business, open)).status)) return fail(409, "READER_IN_USE", "This reader is being used for a sale. Finish or cancel that first.");
  try {
    await getStripe().terminal.readers.del(reader.stripe_reader_id, {}, onAccount(reader.stripe_account_id));
  } catch (err: any) {
    if (err?.code !== "resource_missing") return fail(502, "STRIPE_ERROR", stripeSays(err));
  }
  await PosReader.updateOne({ _id: reader._id }, { $set: { is_active: false } });
  return { ok: true, removed: true };
}
