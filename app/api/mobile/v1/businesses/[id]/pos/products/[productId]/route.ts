import { NextRequest } from "next/server";
import { connectToDb } from "@/lib/db";
import { mobileError, mobileOk } from "@/server/lib/mobileResponse";
import mongoose from "mongoose";
import { OWNER_ADMIN, requireMember } from "@/server/lib/mobileBusinessAuth";
import PosProduct from "@/server/models/PosProduct.model";
import { parseProduct } from "@/server/lib/pos";
import { productItem } from "@/server/lib/posCommon";

type Props = { params: Promise<{ id: string; productId: string }> };

async function change(req: NextRequest, { params }: Props, read: () => Promise<ReturnType<typeof parseProduct>>) {
  try {
    await connectToDb();
    const { id, productId } = await params;
    const access = await requireMember(req, id, { roles: OWNER_ADMIN });
    if (!access.ok) return access.response;
    const input = await read();
    if (!input.ok) return mobileError(input.message, input.status, { field: input.field }, input.code);
    const product = mongoose.isValidObjectId(productId)
      ? await PosProduct.findOneAndUpdate(
          { _id: productId, business_id: String(access.business._id), is_active: true },
          { $set: input.set },
          { returnDocument: "after", runValidators: true },
        ).lean()
      : null;
    if (!product) return mobileError("Product not found", 404, null, "PRODUCT_NOT_FOUND");
    return mobileOk({ product: productItem(product) });
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}

/** Change a product. Past sales keep their price. Owners and admins. */
export const PATCH = (req: NextRequest, props: Props) => change(req, props, async () => parseProduct(await req.json().catch(() => null), true));

/** Take a product off the register (kept, hidden). Owners and admins. */
export const DELETE = (req: NextRequest, props: Props) => change(req, props, async () => ({ ok: true, set: { is_active: false } }));
