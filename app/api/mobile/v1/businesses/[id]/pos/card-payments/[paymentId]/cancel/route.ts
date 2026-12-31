import { NextRequest } from "next/server";
import { connectToDb } from "@/lib/db";
import { mobileError, mobileOk } from "@/server/lib/mobileResponse";
import { requireMember } from "@/server/lib/mobileBusinessAuth";
import { cancelPayment } from "@/server/lib/posCard";

type Props = { params: Promise<{ id: string; paymentId: string }> };

/** Stop a card payment that has not been charged. Any member. */
export async function POST(req: NextRequest, { params }: Props) {
  try {
    await connectToDb();
    const { id, paymentId } = await params;
    const access = await requireMember(req, id);
    if (!access.ok) return access.response;
    const done = await cancelPayment(access.business, paymentId);
    if (!done.ok) return mobileError(done.message, done.status, { field: done.field }, done.code);
    return mobileOk({ payment: done.payment });
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}
