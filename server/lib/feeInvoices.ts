import mongoose from "mongoose";
import Business from "@/server/models/Business.model";
import Payout from "@/server/models/Payout.model";
import FeeInvoice from "@/server/models/FeeInvoice.model";
import { nextCount } from "@/server/models/Counter.model";
import { SETTING_DEFAULTS, isValidAbn } from "@/lib/platform-settings";
import { getSettings } from "./platformSettings";
import { addDays, dayStart, localDate } from "./feedTime";

// Monthly invoices for WHA fees. One per business per calendar month
// (Australia/Sydney), for the WHA fees taken from that business's payouts
// that were PAID in the month. The fee on a payout is what was really taken
// (Payout.fee); nothing is recalculated here.

const TZ = "Australia/Sydney";
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

const cents = (v: unknown) => Math.round((Number(v) || 0) * 100);
const aud = (c: number) => Math.round(c) / 100;

export const isMonth = (v: unknown): v is string => typeof v === "string" && MONTH.test(v);

/** The Sydney calendar month an instant falls in, "YYYY-MM". */
export const monthOf = (at: Date) => localDate(at, TZ).slice(0, 7);

/** The month after "YYYY-MM". */
export function nextMonth(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
}

/** [start, end) of a Sydney calendar month. */
export function monthRange(month: string): { start: Date; end: Date } {
  return { start: dayStart(`${month}-01`, TZ), end: dayStart(`${nextMonth(month)}-01`, TZ) };
}

/** The last day of the month, "YYYY-MM-DD". */
export const lastDayOf = (month: string) => addDays(`${nextMonth(month)}-01`, -1);

/** GST inside a GST-inclusive amount: one eleventh, to the cent. */
export const gstIn = (total: number) => aud(Math.round(cents(total) / 11));

export type Company = { legal_name: string; abn: string; gst_registered: boolean; address: string; support_email: string };

/** The company details from Platform settings (Company tab). */
export async function companyDetails(): Promise<Company> {
  const s = await getSettings({
    "company.legal_name": SETTING_DEFAULTS["company.legal_name"],
    "company.abn": SETTING_DEFAULTS["company.abn"],
    "company.gst_registered": SETTING_DEFAULTS["company.gst_registered"],
    "company.address": SETTING_DEFAULTS["company.address"],
    "company.support_email": SETTING_DEFAULTS["company.support_email"],
  });
  const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  return {
    legal_name: text(s["company.legal_name"]),
    abn: text(s["company.abn"]).replace(/\s+/g, ""),
    gst_registered: s["company.gst_registered"] === true,
    address: text(s["company.address"]),
    support_email: text(s["company.support_email"]),
  };
}

/** Why invoices can't be issued for a month right now, or null when they can. */
export function cannotInvoiceReason(month: string, company: Company, now: Date): string | null {
  if (month >= monthOf(now)) {
    return "That month isn’t finished yet. Invoices can be made once the month is over.";
  }
  if (!company.legal_name || !isValidAbn(company.abn)) {
    return "Add the company’s legal name and ABN in Platform settings (Company) first. Invoices can’t be issued without them.";
  }
  return null;
}

type Group = { _id: string; payouts: { _id: mongoose.Types.ObjectId; week: string; paid_at: Date; gross: number; fee: number }[] };

/** Paid payouts in a month, grouped by business. */
async function paidPayoutsByBusiness(month: string): Promise<Group[]> {
  const { start, end } = monthRange(month);
  return Payout.aggregate([
    { $match: { status: "paid", paid_at: { $gte: start, $lt: end } } },
    { $sort: { paid_at: 1, _id: 1 } },
    { $group: { _id: "$business_id", payouts: { $push: { _id: "$_id", week: "$week", paid_at: "$paid_at", gross: "$gross", fee: "$fee" } } } },
    { $sort: { _id: 1 } },
  ]);
}

export type GenerateResult = {
  month: string;
  /** Invoices made by this run. */
  created: number;
  /** Businesses that already had an invoice for the month. */
  already_issued: number;
  /** Businesses with paid payouts but no WHA fee in the month: no invoice. */
  no_fee: number;
  /** Total WHA fees on the invoices made by this run. */
  fee_total: number;
  numbers: string[];
};

/**
 * Makes the missing invoices for a finished month. Safe to run again: a
 * business that already has an invoice for the month is skipped, and the
 * unique (business, month) index stops two runs at once from making two.
 * The caller checks cannotInvoiceReason first.
 */
export async function generateInvoices(month: string, company: Company, admin: { adminId: string; name?: string | null }, now = new Date()): Promise<GenerateResult> {
  const groups = await paidPayoutsByBusiness(month);
  const { start, end } = monthRange(month);
  const result: GenerateResult = { month, created: 0, already_issued: 0, no_fee: 0, fee_total: 0, numbers: [] };
  if (!groups.length) return result;

  const businessIds = groups.map((g) => String(g._id));
  const existing = new Set(
    (await FeeInvoice.find({ month, business_id: { $in: businessIds } }).select("business_id").lean<{ business_id: string }[]>()).map((i) => i.business_id),
  );
  const businesses = new Map(
    (
      await Business.find({ _id: { $in: businessIds.filter((id) => mongoose.isValidObjectId(id)) } })
        .select("business_name abn_number location email")
        .lean<any[]>()
    ).map((b) => [String(b._id), b]),
  );
  // Invoice numbers run in one sequence per year of issue.
  const year = localDate(now, TZ).slice(0, 4);
  let feeCents = 0;

  for (const g of groups) {
    const businessId = String(g._id);
    if (existing.has(businessId)) {
      result.already_issued++;
      continue;
    }
    const lines = g.payouts
      .filter((p) => cents(p.fee) > 0)
      .map((p) => ({ payout_id: p._id, week: p.week, paid_at: p.paid_at, gross: aud(cents(p.gross)), fee: aud(cents(p.fee)) }));
    const totalFee = lines.reduce((n, l) => n + cents(l.fee), 0);
    if (totalFee <= 0) {
      result.no_fee++;
      continue;
    }
    const b = businesses.get(businessId);
    const seq = await nextCount(`fee_invoice:${year}`);
    const number = `WHA-INV-${year}-${String(seq).padStart(6, "0")}`;
    try {
      await FeeInvoice.create({
        number,
        business_id: businessId,
        month,
        period_start: start,
        period_end: end,
        gst_registered: company.gst_registered,
        supplier: { name: company.legal_name, abn: company.abn, address: company.address, email: company.support_email },
        recipient: {
          name: b?.business_name ?? "",
          abn: typeof b?.abn_number === "string" ? b.abn_number.replace(/\s+/g, "") : "",
          address: b?.location ?? "",
          email: b?.email ?? "",
        },
        lines,
        payout_ids: lines.map((l) => l.payout_id),
        gross_total: aud(lines.reduce((n, l) => n + cents(l.gross), 0)),
        fee_total: aud(totalFee),
        gst_included: company.gst_registered ? gstIn(aud(totalFee)) : 0,
        issued_by: admin.adminId,
        issued_by_name: admin.name ?? "",
        issued_at: now,
      });
    } catch (err: any) {
      // Another run made this business's invoice a moment ago. The number
      // taken here is simply not used.
      if (err?.code === 11000) {
        result.already_issued++;
        continue;
      }
      throw err;
    }
    result.created++;
    result.numbers.push(number);
    feeCents += totalFee;
  }
  result.fee_total = aud(feeCents);
  return result;
}

const iso = (d: unknown) => (d ? new Date(d as Date).toISOString() : null);

export type FeeInvoiceParty = { name: string; abn: string; address: string; email: string };
export type FeeInvoiceLine = { payout_id: string; week: string; paid_at: string | null; gross: number; fee: number };

export type FeeInvoiceSummary = {
  id: string;
  number: string;
  business_id: string;
  business_name: string;
  /** YYYY-MM */
  month: string;
  /** First and last day of the month, YYYY-MM-DD. */
  period_from: string;
  period_to: string;
  fee_total: number;
  gst_included: number;
  gst_registered: boolean;
  /** How many payouts the invoice covers. */
  payouts: number;
  issued_at: string | null;
};

export type FeeInvoiceDetail = FeeInvoiceSummary & {
  supplier: FeeInvoiceParty;
  recipient: FeeInvoiceParty;
  gross_total: number;
  lines: FeeInvoiceLine[];
  issued_by_name: string;
};

/** An invoice as the list rows show it. */
export function invoiceSummary(i: any): FeeInvoiceSummary {
  return {
    id: String(i._id),
    number: i.number as string,
    business_id: String(i.business_id),
    business_name: (i.recipient?.name as string) || "",
    month: i.month as string,
    period_from: `${i.month}-01`,
    period_to: lastDayOf(i.month),
    fee_total: aud(cents(i.fee_total)),
    gst_included: aud(cents(i.gst_included)),
    gst_registered: i.gst_registered === true,
    payouts: (i.lines ?? []).length as number,
    issued_at: iso(i.issued_at),
  };
}

const party = (p: any): FeeInvoiceParty => ({ name: p?.name ?? "", abn: p?.abn ?? "", address: p?.address ?? "", email: p?.email ?? "" });

/** A whole invoice, for the printable page. */
export function invoiceDetail(i: any): FeeInvoiceDetail {
  return {
    ...invoiceSummary(i),
    supplier: party(i.supplier),
    recipient: party(i.recipient),
    gross_total: aud(cents(i.gross_total)),
    lines: (i.lines ?? []).map((l: any) => ({
      payout_id: String(l.payout_id),
      week: l.week as string,
      paid_at: iso(l.paid_at),
      gross: aud(cents(l.gross)),
      fee: aud(cents(l.fee)),
    })),
    issued_by_name: (i.issued_by_name as string) || "",
  };
}
