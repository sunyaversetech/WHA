import { NextRequest } from "next/server";
import { connectToDb } from "@/lib/db";
import { mobileError, mobileOk } from "@/server/lib/mobileResponse";
import { requireMember } from "@/server/lib/mobileBusinessAuth";
import { getPayment } from "@/server/lib/posCard";

type Props = { params: Promise<{ id: string; paymentId: string }> };

/** Where a card payment is up to; records the sale once it is paid. Any member. */
export async function GET(req: NextRequest, { params }: Props) {
  try {
    await connectToDb();
    const { id, paymentId } = await params;
    const access = await requireMember(req, id);
    if (!access.ok) return access.response;
    const done = await getPayment(access.business, paymentId);
    if (!done.ok) return mobileError(done.message, done.status, { field: done.field }, done.code);
    return mobileOk({ payment: done.payment });
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}
