import { NextRequest } from "next/server";
import { Redis } from "@upstash/redis";
import { connectToDb } from "@/lib/db";
import Business from "@/server/models/Business.model";
import { mobileOk, mobileError } from "@/server/lib/mobileResponse";
import { OWNER_ADMIN, requireMember } from "@/server/lib/mobileBusinessAuth";
import { isPubliclyVisible } from "@/server/lib/businessSetup";
import { MAX_EMBED_DOMAINS, cleanDomains, normalizeDomain } from "@/server/lib/embed";

type Props = { params: Promise<{ id: string }> };

// The booking widget a business puts on its own website (owner or admin):
// its address (/embed/:slug) and the websites allowed to show it.

async function view(id: string) {
  const b: any = await Business.findById(id).select("slug status verification isblocked booking_model embed").lean();
  if (!b) return null;
  return {
    slug: b.slug ?? String(b._id),
    // Whether customers can book it right now (a draft or listing-only business can't).
    bookable: isPubliclyVisible(b) && !b.isblocked && b.booking_model !== "listed",
    allowed_domains: cleanDomains(b.embed?.allowed_domains),
    max_domains: MAX_EMBED_DOMAINS,
  };
}

/** proxy.ts keeps each widget's website list for a few minutes: drop it on a change. */
async function forgetFramePolicy(slug: string) {
  if (!process.env.UPSTASH_REDIS_REST_URL || !process.env.UPSTASH_REDIS_REST_TOKEN) return;
  try {
    const redis = new Redis({ url: process.env.UPSTASH_REDIS_REST_URL, token: process.env.UPSTASH_REDIS_REST_TOKEN });
    await redis.del(`embed:frame:${slug.toLowerCase()}`);
  } catch {
    // The stored copy expires by itself.
  }
}

export async function GET(req: NextRequest, { params }: Props) {
  try {
    const { id } = await params;
    await connectToDb();
    const access = await requireMember(req, id, { roles: OWNER_ADMIN });
    if (!access.ok) return access.response;
    const data = await view(id);
    return data ? mobileOk(data) : mobileError("Business not found", 404, null, "BUSINESS_NOT_FOUND");
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}

/** { allowed_domains: string[] }: replaces the list. */
export async function PUT(req: NextRequest, { params }: Props) {
  try {
    const { id } = await params;
    await connectToDb();
    const access = await requireMember(req, id, { roles: OWNER_ADMIN });
    if (!access.ok) return access.response;
    const body = await req.json().catch(() => null);
    if (!body || !Array.isArray(body.allowed_domains)) {
      return mobileError("allowed_domains must be a list", 400, { field: "allowed_domains" }, "VALIDATION_ERROR");
    }
    const bad = body.allowed_domains.find((d: unknown) => !normalizeDomain(d));
    if (bad !== undefined) {
      return mobileError(`"${String(bad).slice(0, 80)}" isn't a website address. Use something like example.com`, 400, { field: "allowed_domains" }, "VALIDATION_ERROR");
    }
    const domains = cleanDomains(body.allowed_domains);
    if (domains.length > MAX_EMBED_DOMAINS) {
      return mobileError(`You can add up to ${MAX_EMBED_DOMAINS} websites`, 400, { field: "allowed_domains" }, "VALIDATION_ERROR");
    }
    await Business.updateOne({ _id: id }, { $set: { "embed.allowed_domains": domains } });
    const data = await view(id);
    if (!data) return mobileError("Business not found", 404, null, "BUSINESS_NOT_FOUND");
    await forgetFramePolicy(data.slug);
    return mobileOk(data);
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}
