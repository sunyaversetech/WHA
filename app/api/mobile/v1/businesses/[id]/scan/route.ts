import { NextRequest } from "next/server";
import { connectToDb } from "@/lib/db";
import { mobileOk, mobileError } from "@/server/lib/mobileResponse";
import { requireMember } from "@/server/lib/mobileBusinessAuth";
import { normaliseCode, scanCode } from "@/server/lib/deals";
import { notifyBusiness } from "@/server/lib/notify";

type Props = { params: Promise<{ id: string }> };

/**
 * The scanner: { code, redeem? }. Without redeem it shows what the code is
 * (a deal, a ticket, already used, or another business's); with redeem: true
 * it redeems the deal or checks the ticket in. Any member. A ticket's own code
 * admits one guest; the order number admits everyone on it not yet in.
 */
export async function POST(req: NextRequest, { params }: Props) {
  try {
    await connectToDb();
    const { id } = await params;
    const access = await requireMember(req, id);
    if (!access.ok) return access.response;
    const body = await req.json().catch(() => null);
    const code = normaliseCode(body?.code);
    if (!code) return mobileError("Enter or scan a code", 400, { field: "code" }, "VALIDATION_ERROR");
    if (body?.redeem != null && typeof body.redeem !== "boolean") {
      return mobileError("redeem must be true or false", 400, { field: "redeem" }, "VALIDATION_ERROR");
    }
    const businessId = String(access.business._id);
    const res = await scanCode(code, businessId, access.person.id, body?.redeem === true);
    if (!res.ok) return mobileError(res.message, res.status, null, res.code);
    if (res.done && res.view.kind === "deal") {
      const customer = res.view.rows.find((r) => r[0] === "Customer")?.[1] ?? "a customer";
      const title = res.view.rows.find((r) => r[0] === "Deal")?.[1] ?? "A deal";
      await notifyBusiness(businessId, {
        kind: "deal_redeemed",
        title: "Deal redeemed",
        body: `${title} was scanned for ${customer}.`,
        href: "/catalog?tab=Deals",
      });
    }
    return mobileOk({ scan: res.view, done: res.done ?? null });
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}
