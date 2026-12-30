// Business websites, dashboard side: what the editor loads, uploads, and
// connecting a business's own domain.
import crypto from "crypto";
import { Redis } from "@upstash/redis";
import { S3Client } from "@aws-sdk/client-s3";
import { createPresignedPost } from "@aws-sdk/s3-presigned-post";
import Business from "@/server/models/Business.model";
import { isPubliclyVisible } from "@/server/lib/businessSetup";
import { cleanDoc } from "@/lib/site/doc";
import { familyOf } from "@/lib/site/templates";
import { firstDocFor } from "@/server/lib/siteData";
import { freeSiteUrl, siteHostCacheKey, siteUrlFor } from "@/server/lib/siteHost";
import {
  VercelApiError,
  addProjectDomain,
  dnsRecords,
  domainsConfigured,
  getDomainConfig,
  getProjectDomain,
  removeProjectDomain,
  verifyProjectDomain,
  type DnsRecord,
} from "@/server/lib/vercelDomains";

export const UPLOAD_LIMITS = {
  image: { maxBytes: 10 * 1024 * 1024, types: { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/avif": "avif" } },
  video: { maxBytes: 50 * 1024 * 1024, types: { "video/mp4": "mp4", "video/webm": "webm" } },
} as const;

/** The largest document a business can save (JSON characters). */
export const MAX_DOC_CHARS = 200_000;

const SITE_FIELDS = "slug business_name status verification isblocked business_category categories image venue_images portfolio_images site";

export type SiteView = {
  slug: string;
  name: string;
  /** The business profile photos, offered in the editor's image pickers. */
  photos: string[];
  /** Whether the business is live on WHA (a website can only be published then). */
  live: boolean;
  category: string | null;
  family: string;
  published: boolean;
  published_at: string | null;
  /** The draft differs from what visitors see. */
  unpublished_changes: boolean;
  draft: ReturnType<typeof cleanDoc>;
  free_url: string | null;
  site_url: string | null;
  domain: null | {
    name: string;
    status: "pending" | "active";
    records: DnsRecord[];
    problem: string | null;
    checked_at: string | null;
    verified_at: string | null;
  };
  domains_enabled: boolean;
  upload_limits: { image_mb: number; video_mb: number };
};

export async function siteView(id: string): Promise<SiteView | null> {
  const b: any = await Business.findById(id).select(SITE_FIELDS).lean();
  if (!b) return null;
  const site = b.site ?? {};
  const category = b.business_category ?? b.categories?.[0] ?? null;
  const slug = b.slug ?? String(b._id);
  const draft = cleanDoc(site.draft ?? site.live ?? firstDocFor(category));
  const live = site.live ? cleanDoc(site.live) : null;
  const d = site.domain?.name ? site.domain : null;
  const photos = [b.image, ...(b.venue_images ?? []), ...(b.portfolio_images ?? [])].filter(
    (u: unknown): u is string => typeof u === "string" && u.startsWith("https://"),
  );
  return {
    slug,
    name: b.business_name ?? "",
    photos,
    live: isPubliclyVisible(b) && !b.isblocked,
    category,
    family: familyOf(category),
    published: site.published === true && !!site.live,
    published_at: site.published_at ? new Date(site.published_at).toISOString() : null,
    unpublished_changes: !live || JSON.stringify(live) !== JSON.stringify(draft),
    draft,
    free_url: freeSiteUrl(slug),
    site_url: siteUrlFor(slug, d),
    domain: d
      ? {
          name: d.name,
          status: d.status === "active" ? "active" : "pending",
          records: Array.isArray(d.records) ? d.records : [],
          problem: d.problem ?? null,
          checked_at: d.checked_at ? new Date(d.checked_at).toISOString() : null,
          verified_at: d.verified_at ? new Date(d.verified_at).toISOString() : null,
        }
      : null,
    domains_enabled: domainsConfigured(),
    upload_limits: { image_mb: UPLOAD_LIMITS.image.maxBytes / 1048576, video_mb: UPLOAD_LIMITS.video.maxBytes / 1048576 },
  };
}

/** proxy.ts keeps which business a custom domain belongs to for a few minutes: drop it after a change. */
export async function forgetSiteHost(...hosts: (string | null | undefined)[]) {
  if (!process.env.UPSTASH_REDIS_REST_URL || !process.env.UPSTASH_REDIS_REST_TOKEN) return;
  const keys = hosts.filter((h): h is string => !!h).map(siteHostCacheKey);
  if (!keys.length) return;
  try {
    const redis = new Redis({ url: process.env.UPSTASH_REDIS_REST_URL, token: process.env.UPSTASH_REDIS_REST_TOKEN });
    await redis.del(...keys);
  } catch {
    // The stored answer expires by itself.
  }
}

// ---------------------------------------------------------------- uploads

const s3 = new S3Client({
  region: process.env.AWS_REGION!,
  credentials: { accessKeyId: process.env.AWS_ACCESS_KEY_ID!, secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY! },
  followRegionRedirects: true,
});

/**
 * A signed form the browser posts the file to, straight to S3 (a 50 MB video
 * can't pass through the app's request size limit). S3 enforces the size
 * and type in the form's policy.
 */
export async function signUpload(businessId: string, kind: "image" | "video", contentType: string) {
  const limit = UPLOAD_LIMITS[kind];
  const ext = (limit.types as Record<string, string>)[contentType];
  if (!ext) return null;
  const bucket = process.env.AWS_BUCKET_NAME!;
  const region = process.env.AWS_REGION!;
  const key = `sites/${businessId}/${Date.now()}-${crypto.randomBytes(6).toString("hex")}.${ext}`;
  const { url, fields } = await createPresignedPost(s3, {
    Bucket: bucket,
    Key: key,
    Conditions: [["content-length-range", 1, limit.maxBytes]],
    Fields: { "Content-Type": contentType, "Cache-Control": "public, max-age=31536000, immutable" },
    Expires: 600,
  });
  return { url, fields, public_url: `https://${bucket}.s3.${region}.amazonaws.com/${key}`, max_bytes: limit.maxBytes };
}

// ---------------------------------------------------------------- domains

export class DomainProblem extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const ignore404 = (e: unknown) => {
  if (e instanceof VercelApiError && e.status === 404) return null;
  throw e;
};

/** Connects `name` (already cleaned) to the business: adds it (and www) to the Vercel project. */
export async function connectDomain(businessId: string, name: string) {
  const b: any = await Business.findById(businessId).select("site.domain").lean();
  const current = b?.site?.domain?.name;
  if (current === name) return;
  if (current) throw new DomainProblem(409, "DOMAIN_ALREADY_SET", `Remove ${current} before connecting another domain.`);
  if (await Business.exists({ "site.domain.name": name, _id: { $ne: businessId } })) {
    throw new DomainProblem(409, "DOMAIN_TAKEN", "Another business on WHA already uses this domain.");
  }

  let added;
  try {
    added = await addProjectDomain(name);
  } catch (e) {
    if (!(e instanceof VercelApiError) || e.status !== 409) throw e;
    // Already on our project (an earlier attempt), or on someone else's.
    added = await getProjectDomain(name).catch(() => null);
    if (!added) {
      throw new DomainProblem(
        409,
        "DOMAIN_IN_USE",
        "This domain is connected to another website host. Remove it there first, then try again.",
      );
    }
  }
  if (added.apexName === name) {
    // www.example.com goes to example.com.
    await addProjectDomain(`www.${name}`, name).catch((e) => {
      if (!(e instanceof VercelApiError) || e.status !== 409) throw e;
    });
  }
  await Business.updateOne(
    { _id: businessId },
    {
      $set: {
        "site.domain": {
          name,
          apex: added.apexName,
          status: "pending",
          records: dnsRecords(name, added.apexName, null, added.verified ? [] : added.verification ?? []),
          added_at: new Date(),
        },
      },
    },
  );
  await checkDomain(businessId);
}

/** Asks Vercel whether the domain's DNS is right yet, and stores the answer. */
export async function checkDomain(businessId: string) {
  const b: any = await Business.findById(businessId).select("site.domain").lean();
  const d = b?.site?.domain;
  if (!d?.name) return;
  let problem: string | null = null;
  let project = await getProjectDomain(d.name).catch(ignore404);
  if (!project) {
    problem = "This domain was removed from WHA's hosting. Remove it here and connect it again.";
  } else if (!project.verified) {
    try {
      project = await verifyProjectDomain(d.name);
    } catch (e) {
      problem = e instanceof VercelApiError ? "The TXT record isn't there yet. Add it, then check again." : "Couldn't check the domain. Try again in a minute.";
    }
  }
  const config = await getDomainConfig(d.name).catch(() => null);
  const active = !!project?.verified && !!config && !config.misconfigured;
  if (!active && !problem) {
    problem = !config
      ? "Couldn't check the domain. Try again in a minute."
      : "The DNS records aren't pointing to WHA yet. Changes at your domain provider can take a few hours.";
  }
  const apex = d.apex ?? project?.apexName ?? d.name;
  await Business.updateOne(
    { _id: businessId },
    {
      $set: {
        "site.domain.status": active ? "active" : "pending",
        "site.domain.records": dnsRecords(d.name, apex, config, project && !project.verified ? project.verification ?? [] : []),
        "site.domain.problem": active ? null : problem,
        "site.domain.checked_at": new Date(),
        ...(active && d.status !== "active" ? { "site.domain.verified_at": new Date() } : {}),
      },
    },
  );
  await forgetSiteHost(d.name);
}

/** Disconnects the business's domain from WHA. */
export async function removeDomain(businessId: string) {
  const b: any = await Business.findById(businessId).select("site.domain").lean();
  const d = b?.site?.domain;
  if (!d?.name) return;
  if (d.apex === d.name) await removeProjectDomain(`www.${d.name}`).catch(ignore404);
  await removeProjectDomain(d.name).catch(ignore404);
  await Business.updateOne({ _id: businessId }, { $unset: { "site.domain": "" } });
  await forgetSiteHost(d.name);
}
