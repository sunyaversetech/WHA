import { NextRequest } from "next/server";
import { connectToDb } from "@/lib/db";
import User from "@/server/models/Auth.model";
import Business from "@/server/models/Business.model";
import BusinessMember from "@/server/models/BusinessMember.model";
import { mobileOk, mobileError } from "@/server/lib/mobileResponse";
import { requireSignedIn } from "@/server/lib/mobileBusinessAuth";
import { listPersonBusinesses, toBusinessDetail } from "@/server/lib/businessViews";
import { parseCreate } from "@/server/lib/businessInput";
import { computeChecklist } from "@/server/lib/businessSetup";

/** Most businesses one person may own (open ones). */
const MAX_OWNED = 10;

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

    if (person.category === "super-admin") {
      return mobileError("Admin accounts cannot own businesses", 403, null, "NOT_ALLOWED");
    }
    const account: any = await User.findById(person.id).select("provider emailVerified googleId appleId").lean();
    const verified = !!account?.emailVerified || !!account?.googleId || !!account?.appleId;
    if (!account || account.provider === "guest" || !verified) {
      return mobileError("Verify your email before adding a business", 403, null, "EMAIL_NOT_VERIFIED");
    }
    const owned = await BusinessMember.find({ user_id: person.id, role: "owner", status: "active" }).select("business_id").lean();
    const open = await Business.countDocuments({ _id: { $in: owned.map((m: any) => m.business_id) }, status: { $ne: "closed" } });
    if (open >= MAX_OWNED) {
      return mobileError(`You can own up to ${MAX_OWNED} businesses`, 403, null, "TOO_MANY_BUSINESSES");
    }

    const body = await req.json().catch(() => null);
    const parsed = await parseCreate(body);
    if (!parsed.ok) return mobileError(parsed.message, parsed.status, parsed.field ? { field: parsed.field } : null, parsed.code);

    let business: any;
    try {
      business = await Business.create({
        ...expandDotted(parsed.set),
        owner_id: person.id,
        status: "draft",
        name: person.name,
        email: person.email,
      });
    } catch (err: any) {
      if (err?.code === 11000) return mobileError("A business with this name already exists", 409, { field: "name" }, "NAME_TAKEN");
      throw err;
    }
    try {
      await BusinessMember.create({
        business_id: business._id,
        user_id: person.id,
        role: "owner",
        status: "active",
        joined_at: new Date(),
      });
    } catch (err) {
      await Business.deleteOne({ _id: business._id });
      throw err;
    }
    // Their first business becomes the one business routes act for by default.
    await User.updateOne({ _id: person.id, active_business_id: null }, { $set: { active_business_id: business._id } });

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
