import { NextRequest } from "next/server";
import { connectToDb } from "@/lib/db";
import { mobileError, mobileOk } from "@/server/lib/mobileResponse";
import { requireMember } from "@/server/lib/mobileBusinessAuth";
import { settleOpen, startPayment } from "@/server/lib/posCard";

type Props = { params: Promise<{ id: string }> };

/** Card payments still open, after recording any that were paid meanwhile (see settleOpen). Any member. */
export async function GET(req: NextRequest, { params }: Props) {
  try {
    await connectToDb();
    const { id } = await params;
    const access = await requireMember(req, id);
    if (!access.ok) return access.response;
    return mobileOk({ items: await settleOpen(access.business) });
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}

/** Charge a card on a reader for a sale (see startPayment). Any member; only owners and admins can discount. */
export async function POST(req: NextRequest, { params }: Props) {
  try {
    await connectToDb();
    const { id } = await params;
    const access = await requireMember(req, id);
    if (!access.ok) return access.response;
    const done = await startPayment(access.business, access.role, access.person, await req.json().catch(() => null));
    if (!done.ok) return mobileError(done.message, done.status, { field: done.field }, done.code);
    return mobileOk({ payment: done.payment });
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}
