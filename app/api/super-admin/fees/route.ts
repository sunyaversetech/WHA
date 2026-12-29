import { NextResponse } from "next/server";
import { connectToDb } from "@/lib/db";
import { requireSuperAdmin } from "@/server/lib/superAdminAuth";
import Payout from "@/server/models/Payout.model";
import FeeInvoice from "@/server/models/FeeInvoice.model";
import FeeOverride from "@/server/models/FeeOverride.model";
import { WHA_FEE_PERCENT } from "@/server/lib/payouts";
import { SERVICE_FEE_PER_TICKET, SURCHARGE_PERCENT } from "@/server/lib/eventTicketPricing";
import { FREE_BUSINESS_LIMIT } from "@/lib/business-plan";
import { inForceAt } from "@/server/lib/fees";
import { companyDetails, monthOf, monthRange } from "@/server/lib/feeInvoices";

// The top of "Fees & plans" in the admin console (super admins only).
// GET → { data: { plan, totals, company } }
//   plan     the one plan that exists, read from the code's own constants
//   totals   WHA fees and sales on PAID payouts (this Sydney month and all
//            time), GST included in issued invoices, special rates in force
//   company  whether the company details invoices need are filled in
// Every figure is a sum of stored records; nothing is estimated.

const money = (v: unknown) => Math.round((Number(v) || 0) * 100) / 100;

async function paidTotals(match: Record<string, unknown>) {
  const [row] = await Payout.aggregate([
    { $match: { status: "paid", ...match } },
    { $group: { _id: null, count: { $sum: 1 }, gross: { $sum: "$gross" }, fee: { $sum: "$fee" } } },
  ]);
  return { payouts: row?.count ?? 0, sales: money(row?.gross), fees: money(row?.fee) };
}

export async function GET() {
  try {
    const auth = await requireSuperAdmin({ superOnly: true });
    if (!auth.ok) return auth.response;
    await connectToDb();

    const now = new Date();
    const month = monthOf(now);
    const { start, end } = monthRange(month);
    const [thisMonth, allTime, invoiced, specialRates, company] = await Promise.all([
      paidTotals({ paid_at: { $gte: start, $lt: end } }),
      paidTotals({}),
      FeeInvoice.aggregate([{ $group: { _id: null, count: { $sum: 1 }, fee: { $sum: "$fee_total" }, gst: { $sum: "$gst_included" } } }]),
      FeeOverride.countDocuments(inForceAt(now)),
      companyDetails(),
    ]);

    return NextResponse.json({
      data: {
        plan: {
          key: "free",
          name: "Free",
          business_limit: FREE_BUSINESS_LIMIT,
          wha_fee_percent: WHA_FEE_PERCENT,
          ticket_fee_per_ticket: SERVICE_FEE_PER_TICKET,
          card_surcharge_percent: Math.round(SURCHARGE_PERCENT * 10000) / 100,
        },
        totals: {
          month,
          this_month: thisMonth,
          all_time: allTime,
          // Fees ÷ sales on paid payouts; null until there is a paid payout with sales.
          take_rate_percent: allTime.sales > 0 ? Math.round((allTime.fees / allTime.sales) * 10000) / 100 : null,
          invoices: { count: invoiced[0]?.count ?? 0, fees: money(invoiced[0]?.fee), gst_included: money(invoiced[0]?.gst) },
          special_rates_in_force: specialRates,
        },
        company: { legal_name: company.legal_name, abn: company.abn, gst_registered: company.gst_registered, ready: !!company.legal_name && !!company.abn },
      },
    });
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || "Internal Server Error" }, { status: 500 });
  }
}
