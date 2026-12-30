import { NextRequest } from "next/server";
import { connectToDb } from "@/lib/db";
import { mobileError, mobileOk } from "@/server/lib/mobileResponse";
import { requireMember } from "@/server/lib/mobileBusinessAuth";
import { businessTz } from "@/server/lib/bizBookings";
import { findOrder, orderView } from "@/server/lib/pos";

type Props = { params: Promise<{ id: string; orderId: string }> };

/** One sale. Any member. */
export async function GET(req: NextRequest, { params }: Props) {
  try {
    await connectToDb();
    const { id, orderId } = await params;
    const access = await requireMember(req, id);
    if (!access.ok) return access.response;
    const order = await findOrder(String(access.business._id), orderId);
    if (!order) return mobileError("Sale not found", 404, null, "ORDER_NOT_FOUND");
    return mobileOk({ order: orderView(order, businessTz(access.business)) });
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}
