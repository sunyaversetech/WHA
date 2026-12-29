import { NextRequest, NextResponse } from "next/server";
import { getAuthUserDetailed } from "@/server/lib/getAuthUser";
import { cannotHoldBusinessReason } from "@/server/lib/mobileBusinessAuth";
import { businessAllowance, businessLimitMessage } from "@/server/lib/businessPlan";
import { businessNameTaken, freeSlugFor } from "@/server/lib/businessInput";
import { createOwnedBusiness } from "@/server/lib/businessCreate";
import { toBusinessSummary } from "@/server/lib/businessViews";
import { uploadToS3 } from "@/server/lib/function";

// Add a business from the website. A business is not a login of its own: the
// signed-in person adds it and becomes its owner, exactly as in the app
// (POST /api/mobile/v1/businesses). The website's form collects the whole
// profile in one go, so the business goes straight to review instead of
// starting as a draft with a setup checklist.
//
// Body: multipart form with business_name, business_category, location
// (required), and business_type, phone_number, city, latitude, longitude,
// is24_7, schedule (JSON), community (JSON), image, venue_image_0..8.

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_VENUE_IMAGES = 9;

const refuse = (status: number, message: string, code: string, extra: Record<string, unknown> = {}) =>
  NextResponse.json({ message, code, ...extra }, { status });

const text = (v: FormDataEntryValue | null) => (typeof v === "string" ? v.trim() : "");

function parseJson<T>(v: FormDataEntryValue | null, fallback: T): T {
  if (typeof v !== "string" || !v) return fallback;
  try {
    return JSON.parse(v);
  } catch {
    return fallback;
  }
}

function coordinate(v: FormDataEntryValue | null, max: number): number | undefined {
  if (typeof v !== "string" || !v) return undefined;
  const n = Number(v);
  return Number.isFinite(n) && Math.abs(n) <= max ? n : undefined;
}

const isImage = (f: FormDataEntryValue | null): f is File =>
  !!f && typeof f !== "string" && f.size > 0;

export async function POST(req: NextRequest) {
  try {
    const auth = await getAuthUserDetailed(req);
    if (!auth.user) {
      return refuse(401, "Sign in to your WHA account to add a business.", "SIGN_IN_REQUIRED");
    }
    const person = auth.user;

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
    const business_type = text(formData.get("business_type"));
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
    if (business_type && business_type !== "employee_based" && business_type !== "item_based") {
      return refuse(400, "Unknown business type", "INVALID_FIELD", { field: "business_type" });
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

    const images: File[] = [];
    const cover = formData.get("image");
    if (isImage(cover)) images.push(cover);
    for (let i = 0; i < MAX_VENUE_IMAGES; i++) {
      const file = formData.get(`venue_image_${i}`);
      if (!isImage(file)) break;
      images.push(file);
    }
    for (const file of images) {
      if (!file.type.startsWith("image/") || file.size > MAX_IMAGE_BYTES) {
        return refuse(400, "Photos must be images of up to 5 MB each", "INVALID_FIELD", { field: "image" });
      }
    }

    const community = parseJson<unknown>(formData.get("community"), []);
    const schedule = parseJson<unknown>(formData.get("schedule"), null);
    const latitude = coordinate(formData.get("latitude"), 90);
    const longitude = coordinate(formData.get("longitude"), 180);

    // Upload last, once everything else has passed. One failed photo is
    // skipped rather than failing the whole request, as before.
    const urls: string[] = [];
    for (const file of images) {
      try {
        const res = await uploadToS3(Buffer.from(await file.arrayBuffer()), file.name, file.type);
        if (res?.Location) urls.push(res.Location);
      } catch {
        // skip this photo
      }
    }
    const coverUploaded = isImage(cover) && urls.length > 0;

    const created = await createOwnedBusiness(person, {
      business_name,
      slug,
      business_category,
      categories: [business_category],
      business_type: business_type || undefined,
      phone_number: phone_number || undefined,
      city: city || undefined,
      city_name: city || undefined,
      location,
      latitude: latitude !== undefined && longitude !== undefined ? latitude : undefined,
      longitude: latitude !== undefined && longitude !== undefined ? longitude : undefined,
      is24_7: formData.get("is24_7") === "true",
      schedule: schedule && typeof schedule === "object" ? schedule : null,
      community: Array.isArray(community)
        ? community.filter((c): c is string => typeof c === "string").slice(0, 3)
        : [],
      image: coverUploaded ? urls[0] : undefined,
      venue_images: coverUploaded ? urls.slice(1) : urls,
      // The form is the whole profile, so it is submitted for review at once.
      status: "in_review",
      verification: { submitted_at: new Date() },
    });
    if (!created.ok) {
      return refuse(created.status, created.message, created.code, created.field ? { field: created.field } : {});
    }

    return NextResponse.json(
      {
        message: "Business added. We'll review it before it goes live.",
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
