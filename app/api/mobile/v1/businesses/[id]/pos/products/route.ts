import { NextRequest } from "next/server";
import { connectToDb } from "@/lib/db";
import { mobileError, mobileOk } from "@/server/lib/mobileResponse";
import { OWNER_ADMIN, requireMember } from "@/server/lib/mobileBusinessAuth";
import PosProduct from "@/server/models/PosProduct.model";
import { parseProduct, productItem } from "@/server/lib/pos";

type Props = { params: Promise<{ id: string }> };

const MAX_PRODUCTS = 2000;

/** Add a product: { name, price_cents, category?, gst_free? }. Owners and admins. */
export async function POST(req: NextRequest, { params }: Props) {
  try {
    await connectToDb();
    const access = await requireMember(req, (await params).id, { roles: OWNER_ADMIN });
    if (!access.ok) return access.response;
    const input = parseProduct(await req.json().catch(() => null), false);
    if (!input.ok) return mobileError(input.message, input.status, { field: input.field }, input.code);
    const business_id = String(access.business._id);
    if ((await PosProduct.countDocuments({ business_id, is_active: true })) >= MAX_PRODUCTS) {
      return mobileError(`You can have up to ${MAX_PRODUCTS} products`, 409, null, "TOO_MANY_PRODUCTS");
    }
    const product = await PosProduct.create({ ...input.set, business_id });
    return mobileOk({ product: productItem(product) }, null, 201);
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}
