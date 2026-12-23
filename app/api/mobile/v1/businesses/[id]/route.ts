import { NextRequest } from "next/server";
import { connectToDb } from "@/lib/db";
import { mobileOk, mobileError } from "@/server/lib/mobileResponse";
import { OWNER_ADMIN, requireMember } from "@/server/lib/mobileBusinessAuth";
import { toBusinessDetail } from "@/server/lib/businessViews";
import { computeChecklist, latestIdentity } from "@/server/lib/businessSetup";
import { businessDuplicateError, parsePatch } from "@/server/lib/businessInput";
import { writeBusiness } from "@/server/lib/businessAccess";
import { stripeConfigured } from "@/server/lib/stripeClient";
import { stripeFailure, updatePayoutSchedule } from "@/server/lib/businessStripe";

type Props = { params: Promise<{ id: string }> };

/** One business with its setup checklist. Any member; a blocked business can still be viewed. */
export async function GET(req: NextRequest, { params }: Props) {
  try {
    await connectToDb();
    const { id } = await params;
    const access = await requireMember(req, id, { allowBlocked: true });
    if (!access.ok) return access.response;
    const identity = await latestIdentity(id);
    return mobileOk({
      business: toBusinessDetail(access.business, access.role),
      checklist: computeChecklist(access.business, identity),
    });
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}

/**
 * Edit business details and settings (owner or admin; payout_schedule is
 * owner-only, and reaches Stripe when payouts are connected). Photos are
 * uploaded through PATCH /api/business/settings with the X-Business-Id header.
 * See docs/mobile/04-api-reference.md for fields.
 */
export async function PATCH(req: NextRequest, { params }: Props) {
  try {
    await connectToDb();
    const { id } = await params;
    const access = await requireMember(req, id, { roles: OWNER_ADMIN });
    if (!access.ok) return access.response;
    const body = await req.json().catch(() => null);
    const parsed = await parsePatch(body, access.business, access.role);
    if (!parsed.ok) return mobileError(parsed.message, parsed.status, parsed.field ? { field: parsed.field } : null, parsed.code);

    // A connected payout account takes the new schedule in Stripe first.
    const schedule = parsed.set["payouts.schedule"] as string | undefined;
    const accountId = access.business.payouts?.stripe_account_id;
    if (schedule && accountId && schedule !== access.business.payouts?.schedule) {
      if (!stripeConfigured()) {
        return mobileError("Payouts are not available right now", 503, null, "STRIPE_NOT_CONFIGURED");
      }
      try {
        await updatePayoutSchedule(accountId, schedule);
      } catch (err) {
        return stripeFailure(err, { business: id, route: "payout_schedule" });
      }
    }

    let updated: any;
    try {
      updated = await writeBusiness(id, parsed.set);
    } catch (err: any) {
      const dup = businessDuplicateError(err);
      if (dup) {
        if (dup.code !== "NAME_TAKEN") console.error("Business save hit a unique index:", err?.keyPattern ?? err?.message);
        return mobileError(dup.message, dup.status, dup.field ? { field: dup.field } : null, dup.code);
      }
      throw err;
    }
    if (!updated) return mobileError("Business not found", 404, null, "BUSINESS_NOT_FOUND");
    return mobileOk({
      business: toBusinessDetail(updated, access.role),
      checklist: computeChecklist(updated, await latestIdentity(id)),
    });
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}
