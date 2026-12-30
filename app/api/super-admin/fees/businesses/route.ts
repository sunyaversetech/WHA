import { NextRequest, NextResponse } from "next/server";
import mongoose from "mongoose";
import { connectToDb } from "@/lib/db";
import { requireSuperAdmin } from "@/server/lib/superAdminAuth";
import Business from "@/server/models/Business.model";
import { WHA_FEE_PERCENT } from "@/server/lib/payouts";
import { overridePercentFor } from "@/server/lib/fees";

// Finds businesses to give a special fee rate to (super admins only).
// GET ?q=<name, or a whole business id> → { data: [{ id, name, city, status,
//   current_fee_percent, has_special_rate }] }, at most 8.

const MAX = 8;
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export async function GET(req: NextRequest) {
  try {
    const auth = await requireSuperAdmin({ superOnly: true });
    if (!auth.ok) return auth.response;
    const q = (req.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 80);
    if (q.length < 2) return NextResponse.json({ data: [] });

    await connectToDb();
    const filter = /^[a-f0-9]{24}$/i.test(q) && mongoose.isValidObjectId(q) ? { _id: q } : { business_name: new RegExp(esc(q), "i") };
    const rows = await Business.find(filter).select("business_name city city_name status").sort({ business_name: 1 }).limit(MAX).lean<any[]>();
    const now = new Date();
    const data = await Promise.all(
      rows.map(async (b) => {
        const special = await overridePercentFor(String(b._id), now);
        return {
          id: String(b._id),
          name: (b.business_name as string) ?? "",
          city: (b.city_name || b.city || null) as string | null,
          status: (b.status ?? null) as string | null,
          current_fee_percent: special ?? WHA_FEE_PERCENT,
          has_special_rate: special !== null,
        };
      }),
    );
    return NextResponse.json({ data });
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || "Internal Server Error" }, { status: 500 });
  }
}
