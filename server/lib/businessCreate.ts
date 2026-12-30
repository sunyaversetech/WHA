import User from "@/server/models/Auth.model";
import Business from "@/server/models/Business.model";
import BusinessMember from "@/server/models/BusinessMember.model";
import { businessDuplicateError } from "./businessInput";

// The one way a business comes to exist: a signed-in person adds it and
// becomes its owner. Used by the app (POST /api/mobile/v1/businesses) and the
// website (POST /api/auth/business/signup). Callers check who may add a
// business and the plan limit first.

export type CreateBusinessResult =
  | { ok: true; business: any }
  | { ok: false; status: number; code: string; message: string; field?: string };

export async function createOwnedBusiness(
  person: { id: string; name?: string; email: string },
  fields: Record<string, any>,
): Promise<CreateBusinessResult> {
  let business: any;
  try {
    business = await Business.create({
      ...fields,
      owner_id: person.id,
      // The owner's name and email, as contact details until they set others.
      name: person.name,
      email: person.email,
    });
  } catch (err: any) {
    const dup = businessDuplicateError(err);
    if (dup) {
      if (dup.code !== "NAME_TAKEN") console.error("Business save hit a unique index:", err?.keyPattern ?? err?.message);
      return { ok: false, status: dup.status, code: dup.code, message: dup.message, field: dup.field };
    }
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
  return { ok: true, business };
}
