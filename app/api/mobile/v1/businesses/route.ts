import { NextRequest } from "next/server";
import { connectToDb } from "@/lib/db";
import { mobileOk, mobileError } from "@/server/lib/mobileResponse";
import { refuseUnlessCanHoldBusiness, requireSignedIn } from "@/server/lib/mobileBusinessAuth";
import { listPersonBusinesses, toBusinessDetail } from "@/server/lib/businessViews";
import { parseCreate } from "@/server/lib/businessInput";
import { businessAllowance, businessLimitMessage } from "@/server/lib/businessPlan";
import { createOwnedBusiness } from "@/server/lib/businessCreate";
import { computeChecklist } from "@/server/lib/businessSetup";
import { REGISTRATIONS_CLOSED_MESSAGE, businessRegistrationsOpen } from "@/server/lib/featureSwitches";

/** The signed-in person's businesses (same list as GET /me). */
export async function GET(req: NextRequest) {
  try {
    await connectToDb();
    const auth = await requireSignedIn(req);
    if (!auth.ok) return auth.response;
    return mobileOk({ businesses: await listPersonBusinesses(auth.person) });
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}

/**
 * Add a business (Add a business, steps 1 and 2). It starts as a draft that
 * only its members can see; the setup checklist and POST /:id/submit take it
 * live. Body: { name, mode: "venue" | "mobile", address? (venue),
 * city? (required for mobile), latitude?, longitude?, categories: string[] }.
 */
export async function POST(req: NextRequest) {
  try {
    await connectToDb();
    const auth = await requireSignedIn(req);
    if (!auth.ok) return auth.response;
    const person = auth.person;

    // Platform settings → "New business registrations" (admin console).
    if (!(await businessRegistrationsOpen())) {
      return mobileError(REGISTRATIONS_CLOSED_MESSAGE, 403, null, "REGISTRATIONS_CLOSED");
    }

    const refused = await refuseUnlessCanHoldBusiness(person, "add");
    if (refused) return refused;
    // The plan limit (two businesses on the free plan), same as the website.
    const allowance = await businessAllowance(person);
    if (!allowance.can_add) {
      return mobileError(
        businessLimitMessage(allowance.limit),
        403,
        { limit: allowance.limit, used: allowance.used, plan: allowance.plan },
        "TOO_MANY_BUSINESSES",
      );
    }

    const body = await req.json().catch(() => null);
    const parsed = await parseCreate(body);
    if (!parsed.ok) return mobileError(parsed.message, parsed.status, parsed.field ? { field: parsed.field } : null, parsed.code);

    const created = await createOwnedBusiness(person, { ...expandDotted(parsed.set), status: "draft" });
    if (!created.ok) {
      return mobileError(created.message, created.status, created.field ? { field: created.field } : null, created.code);
    }
    const business = created.business;

    const doc = business.toObject();
    return mobileOk(
      { business: toBusinessDetail(doc, "owner"), checklist: computeChecklist(doc, null) },
      null,
      201,
    );
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}

/** { "a.b": 1 } → { a: { b: 1 } }, for creating a document from update paths. */
function expandDotted(set: Record<string, unknown>): Record<string, any> {
  const out: Record<string, any> = {};
  for (const [path, value] of Object.entries(set)) {
    const keys = path.split(".");
    let node = out;
    for (const k of keys.slice(0, -1)) node = node[k] ??= {};
    node[keys[keys.length - 1]] = value;
  }
  return out;
}
