import { NextRequest } from "next/server";
import { connectToDb } from "@/lib/db";
import { mobileError, mobileOk } from "@/server/lib/mobileResponse";
import { OWNER_ADMIN, requireMember } from "@/server/lib/mobileBusinessAuth";
import PosProduct from "@/server/models/PosProduct.model";
import { randomUUID } from "crypto";
import { parseProduct } from "@/server/lib/pos";
import { productItem } from "@/server/lib/posCommon";
import { moveStock } from "@/server/lib/posStock";

type Props = { params: Promise<{ id: string }> };

const MAX_PRODUCTS = 2000;

/** Add a product: { name, price_cents, category?, gst_free?, stock?, low_stock_at? }. Owners and admins. */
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
    // The first count goes through a stock move, so it's in the product's history.
    const { stock, ...fields } = input.set;
    const product = (await PosProduct.create({ ...fields, business_id })).toObject();
    if (typeof stock === "number") {
      await moveStock(business_id, String(product._id), { key: randomUUID(), kind: "count", quantity: stock, person: access.person });
      product.stock = stock;
    }
    return mobileOk({ product: productItem(product) }, null, 201);
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}
