import { NextResponse } from "next/server";
import { connectToDb } from "@/lib/db";
import Business from "@/server/models/Business.model";
import { resolveBusinessBySlugOrId } from "@/lib/resolve-business";
import { bookingPolicyFor } from "@/server/lib/bookingRules";
import { findOrCreateGuestUser } from "@/server/lib/guestAuth";
import { checkAuthAbuseLimit } from "@/server/lib/mobileRateLimit";
import { domainAllowed, normalizeDomain, signEmbedToken } from "@/server/lib/embed";

const refuse = (status: number, code: string, message: string, field?: string) =>
  NextResponse.json({ success: false, code, message, ...(field ? { field } : {}) }, { status });

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/**
 * The website widget's guest checkout: { slug, name, email, phone, domain? }.
 * Finds or makes the customer by email (the same rule as guest ticket
 * checkout) and answers a short-lived token that can only hold a time, pay
 * and book at this one business. It never signs anyone in, and the answer is
 * the same whether or not the email already has an account.
 */
export async function POST(req: Request) {
  try {
    if (!(await checkAuthAbuseLimit(req, "guest"))) {
      return refuse(429, "TOO_MANY_ATTEMPTS", "Too many attempts. Please try again later.");
    }
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") return refuse(400, "INVALID_BODY", "Send a JSON body");
    const name = typeof body.name === "string" ? body.name.trim() : "";
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const phone = typeof body.phone === "string" ? body.phone.trim() : "";
    if (name.length < 2 || name.length > 80) return refuse(400, "VALIDATION_ERROR", "Enter your name", "name");
    if (email.length > 120 || !EMAIL.test(email)) return refuse(400, "VALIDATION_ERROR", "Enter a valid email address", "email");
    if (!/^\+?[\d\s()-]{6,20}$/.test(phone)) return refuse(400, "VALIDATION_ERROR", "Enter a valid phone number", "phone");
    if (typeof body.slug !== "string" || !body.slug.trim()) return refuse(400, "VALIDATION_ERROR", "slug is required", "slug");

    await connectToDb();
    const found: any = await resolveBusinessBySlugOrId(body.slug.trim());
    if (!found) return refuse(404, "BUSINESS_UNAVAILABLE", "Online booking isn't available for this business.");
    const gate = await bookingPolicyFor(String(found._id));
    if (!gate.ok) return refuse(gate.code === "BUSINESS_UNAVAILABLE" ? 404 : 409, gate.code, gate.message);

    // The website showing the widget, as its page reported it. Recorded only
    // when it is on the business's list; any other website is turned away
    // (the page itself is also refused by the browser, see proxy.ts).
    let domain: string | null = null;
    if (body.domain != null && body.domain !== "") {
      domain = normalizeDomain(body.domain);
      const biz: any = await Business.findById(found._id).select("embed").lean();
      if (!domainAllowed(biz?.embed?.allowed_domains, domain)) {
        return refuse(403, "DOMAIN_NOT_ALLOWED", "This website isn't set up to take bookings for this business.");
      }
    }

    const { user } = await findOrCreateGuestUser({ name, email, phone });
    if (user.isblocked || user.deletedAt || user.category !== "user") {
      return refuse(403, "EMAIL_NOT_ALLOWED", "This email can't be used to book here. Try another email address.", "email");
    }

    const { token, expires_in } = await signEmbedToken({ sub: String(user._id), business_id: String(found._id), domain });
    return NextResponse.json({ success: true, token, expires_in });
  } catch (error: any) {
    return refuse(500, "INTERNAL_ERROR", error?.message || "Something went wrong");
  }
}
