import { NextRequest, NextResponse } from "next/server";
import { getAuthUserDetailed } from "@/server/lib/getAuthUser";
import { cannotHoldBusinessReason } from "@/server/lib/mobileBusinessAuth";
import { businessAllowance, businessLimitMessage } from "@/server/lib/businessPlan";
import { businessNameTaken, freeSlugFor } from "@/server/lib/businessInput";
import { createOwnedBusiness } from "@/server/lib/businessCreate";
import { toBusinessSummary } from "@/server/lib/businessViews";
import { REGISTRATIONS_CLOSED_MESSAGE, businessRegistrationsOpen } from "@/server/lib/featureSwitches";

// Add a business from the website. A business is not a login of its own: the
// signed-in person adds it and becomes its owner, exactly as in the app
// (POST /api/mobile/v1/businesses). Registering is deliberately short: name,
// category and address. The business starts as a draft that only its members
// can see; the owner finishes the profile from the dashboard's setup
// checklist and then requests verification
// (POST /api/mobile/v1/businesses/:id/submit), the same steps as in the app.
//
// Body: multipart form with business_name, business_category, location
// (required), and city, latitude, longitude, phone_number (optional).

const refuse = (status: number, message: string, code: string, extra: Record<string, unknown> = {}) =>
  NextResponse.json({ message, code, ...extra }, { status });

const text = (v: FormDataEntryValue | null) => (typeof v === "string" ? v.trim() : "");

function coordinate(v: FormDataEntryValue | null, max: number): number | undefined {
  if (typeof v !== "string" || !v) return undefined;
  const n = Number(v);
  return Number.isFinite(n) && Math.abs(n) <= max ? n : undefined;
}

export async function POST(req: NextRequest) {
  try {
    const auth = await getAuthUserDetailed(req);
    if (!auth.user) {
      return refuse(401, "Sign in to your WHA account to add a business.", "SIGN_IN_REQUIRED");
    }
    const person = auth.user;

    // Platform settings → "New business registrations" (admin console).
    if (!(await businessRegistrationsOpen())) {
      return refuse(403, REGISTRATIONS_CLOSED_MESSAGE, "REGISTRATIONS_CLOSED");
    }

    const notAllowed = await cannotHoldBusinessReason(person, "add");
    if (notAllowed) return refuse(403, notAllowed.message, notAllowed.code);

    const allowance = await businessAllowance(person);
    if (!allowance.can_add) {
      return refuse(403, businessLimitMessage(allowance.limit), "TOO_MANY_BUSINESSES", {
        limit: allowance.limit,
        used: allowance.used,
        plan: allowance.plan,
      });
    }

    const formData = await req.formData();
    const business_name = text(formData.get("business_name"));
    const business_category = text(formData.get("business_category"));
    const location = text(formData.get("location"));
    const city = text(formData.get("city"));
    const phone_number = text(formData.get("phone_number"));

    if (business_name.length < 2 || business_name.length > 80) {
      return refuse(400, "Business name must be 2 to 80 characters", "INVALID_FIELD", { field: "business_name" });
    }
    if (!business_category || business_category.length > 40) {
      return refuse(400, "Please select a category", "INVALID_FIELD", { field: "business_category" });
    }
    if (location.length < 3 || location.length > 200) {
      return refuse(400, "Business address is required", "INVALID_FIELD", { field: "location" });
    }
    if (phone_number.length > 30 || city.length > 60) {
      return refuse(400, "Phone number or city is too long", "INVALID_FIELD");
    }

    // Names are unique across Australia: check businesses and legacy accounts.
    if (await businessNameTaken(business_name)) {
      return refuse(409, "A business with this name already exists", "NAME_TAKEN", { field: "business_name" });
    }
    const slug = await freeSlugFor(business_name);
    if (!slug) {
      return refuse(409, "A business with a very similar name already exists", "NAME_TAKEN", { field: "business_name" });
    }

    const latitude = coordinate(formData.get("latitude"), 90);
    const longitude = coordinate(formData.get("longitude"), 180);
    const located = latitude !== undefined && longitude !== undefined;

    const created = await createOwnedBusiness(person, {
      business_name,
      slug,
      business_category,
      categories: [business_category],
      phone_number: phone_number || undefined,
      city: city || undefined,
      city_name: city || undefined,
      location,
      latitude: located ? latitude : undefined,
      longitude: located ? longitude : undefined,
      mode: "venue",
      // A draft: finished from the setup checklist, then sent for review.
      status: "draft",
    });
    if (!created.ok) {
      return refuse(created.status, created.message, created.code, created.field ? { field: created.field } : {});
    }

    return NextResponse.json(
      {
        message: "Business added. Finish its profile, then request verification.",
        success: true,
        businessId: String(created.business._id),
        business: toBusinessSummary(created.business.toObject(), "owner"),
      },
      { status: 201 },
    );
  } catch (error: any) {
    return NextResponse.json({ message: error.message || "Internal Server Error" }, { status: 500 });
  }
}
