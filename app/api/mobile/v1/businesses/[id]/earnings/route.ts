import { NextRequest } from "next/server";
import { connectToDb } from "@/lib/db";
import { mobileOk, mobileError } from "@/server/lib/mobileResponse";
import { OWNER_ADMIN, requireMember } from "@/server/lib/mobileBusinessAuth";
import { earningsView } from "@/server/lib/payouts";

type Props = { params: Promise<{ id: string }> };

/** Money: this week's sales, the next payout, recent transactions and payouts. Owners and admins. */
export async function GET(req: NextRequest, { params }: Props) {
  try {
    await connectToDb();
    const { id } = await params;
    const access = await requireMember(req, id, { roles: OWNER_ADMIN, allowBlocked: true });
    if (!access.ok) return access.response;
    return mobileOk(await earningsView(access.business));
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}
