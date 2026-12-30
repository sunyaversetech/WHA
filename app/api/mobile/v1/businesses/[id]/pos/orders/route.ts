import { NextRequest } from "next/server";
import { connectToDb } from "@/lib/db";
import { mobileError, mobileOk } from "@/server/lib/mobileResponse";
import { requireMember } from "@/server/lib/mobileBusinessAuth";
import { businessTz } from "@/server/lib/bizBookings";
import { createSale, orderView, posDay } from "@/server/lib/pos";

type Props = { params: Promise<{ id: string }> };

/** A day's sales and totals: ?date=YYYY-MM-DD (today without it). Any member. */
export async function GET(req: NextRequest, { params }: Props) {
  try {
    await connectToDb();
    const access = await requireMember(req, (await params).id);
    if (!access.ok) return access.response;
    const date = new URL(req.url).searchParams.get("date");
    if (date && (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date)))) {
      return mobileError("date must be YYYY-MM-DD", 400, { field: "date" }, "VALIDATION_ERROR");
    }
    return mobileOk(await posDay(access.business, date));
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}

/** Record a sale (see createSale). Any member; only owners and admins can discount. */
export async function POST(req: NextRequest, { params }: Props) {
  try {
    await connectToDb();
    const access = await requireMember(req, (await params).id);
    if (!access.ok) return access.response;
    const sale = await createSale(access.business, access.role, access.person, await req.json().catch(() => null));
    if (!sale.ok) return mobileError(sale.message, sale.status, { field: sale.field }, sale.code);
    return mobileOk({ order: orderView(sale.order, businessTz(access.business)) }, null, sale.created ? 201 : 200);
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}
