import { NextRequest } from "next/server";
import { connectToDb } from "@/lib/db";
import { mobileError, mobileOk } from "@/server/lib/mobileResponse";
import { requireMember } from "@/server/lib/mobileBusinessAuth";
import { posCatalog } from "@/server/lib/pos";

type Props = { params: Promise<{ id: string }> };

/** What the register can sell: active services and products. Any member. */
export async function GET(req: NextRequest, { params }: Props) {
  try {
    await connectToDb();
    const access = await requireMember(req, (await params).id);
    if (!access.ok) return access.response;
    return mobileOk(await posCatalog(access.business, access.role));
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}
