import { NextRequest } from "next/server";
import { connectToDb } from "@/lib/db";
import { mobileError, mobileOk } from "@/server/lib/mobileResponse";
import { OWNER_ADMIN, requireMember } from "@/server/lib/mobileBusinessAuth";
import { businessTz } from "@/server/lib/bizBookings";
import { orderView, refundSale } from "@/server/lib/pos";

type Props = { params: Promise<{ id: string; orderId: string }> };

/** Record a refund (see refundSale). Reader payments go back to the card; anything else the business hands back itself. Owners and admins. */
export async function POST(req: NextRequest, { params }: Props) {
  try {
    await connectToDb();
    const { id, orderId } = await params;
    const access = await requireMember(req, id, { roles: OWNER_ADMIN });
    if (!access.ok) return access.response;
    const done = await refundSale(String(access.business._id), orderId, access.person, await req.json().catch(() => null));
    if (!done.ok) return mobileError(done.message, done.status, { field: done.field }, done.code);
    return mobileOk({ order: orderView(done.order, businessTz(access.business)) });
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}
