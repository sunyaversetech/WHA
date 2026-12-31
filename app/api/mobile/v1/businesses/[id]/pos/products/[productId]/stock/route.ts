import { NextRequest } from "next/server";
import { connectToDb } from "@/lib/db";
import { mobileError, mobileOk } from "@/server/lib/mobileResponse";
import { OWNER_ADMIN, requireMember } from "@/server/lib/mobileBusinessAuth";
import { adjustStock, stockHistory } from "@/server/lib/posStock";

type Props = { params: Promise<{ id: string; productId: string }> };

/** A product's last stock changes. Owners and admins. */
export async function GET(req: NextRequest, { params }: Props) {
  try {
    await connectToDb();
    const { id, productId } = await params;
    const access = await requireMember(req, id, { roles: OWNER_ADMIN });
    if (!access.ok) return access.response;
    return mobileOk({ items: await stockHistory(access.business, productId) });
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}

/** Receive, remove or count stock (see adjustStock). Owners and admins. */
export async function POST(req: NextRequest, { params }: Props) {
  try {
    await connectToDb();
    const { id, productId } = await params;
    const access = await requireMember(req, id, { roles: OWNER_ADMIN });
    if (!access.ok) return access.response;
    const done = await adjustStock(String(access.business._id), productId, access.person, await req.json().catch(() => null));
    if (!done.ok) return mobileError(done.message, done.status, { field: done.field }, done.code);
    return mobileOk({ product: done.product });
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}
