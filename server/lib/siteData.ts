// Everything a business website shows, loaded on the server. The page's
// layout comes from the saved document; the facts (services, hours, reviews,
// team, photos) come live from WHA so they never go stale.
import { cache } from "react";
import { connectToDb } from "@/lib/db";
import { resolveBusinessBySlugOrId } from "@/lib/resolve-business";
import Business from "@/server/models/Business.model";
import { Review } from "@/server/models/Review.model";
import { Employee } from "@/server/models/Employee.model";
import { OperatingHours } from "@/server/models/OperatingHour.model";
import { loadEmbedData } from "@/server/lib/embedData";
import { siteUrlFor, freeSiteUrl } from "@/server/lib/siteHost";
import { cleanDoc, starterDoc, type SiteDoc } from "@/lib/site/doc";
import { docFromTemplate, familyOf, templatesFor } from "@/lib/site/templates";
import type { SiteData } from "@/components/Site/types";

const PUBLIC_FIELDS =
  "business_name slug image venue_images portfolio_images about city_name city location latitude longitude phone_number email " +
  "instagram parking_note business_category categories booking_model booking_link rating_avg review_count site";

/** The first template for the business's family, so a new site already looks like it belongs to them. */
export function firstDocFor(category: string | null | undefined): SiteDoc {
  const first = templatesFor(familyOf(category))[0];
  return (first && docFromTemplate(first.id)) || starterDoc();
}

type Options = {
  /** Show the draft instead of the published page (the editor's preview). */
  preview?: boolean;
  /** Show a template instead of either (the template picker's preview). */
  template?: string | null;
};

export const loadSite = cache(async (slug: string, preview: boolean, template: string | null): Promise<SiteData | null> =>
  load(slug, { preview, template }),
);

async function load(slug: string, opts: Options): Promise<SiteData | null> {
  try {
    await connectToDb();
    const found: any = await resolveBusinessBySlugOrId(slug);
    if (!found) return null;
    const biz: any = await Business.findById(found._id).select(PUBLIC_FIELDS).lean();
    if (!biz) return null;
    const site = biz.site ?? {};
    const published = site.published === true && !!site.live;
    if (!published && !opts.preview) return null;

    const category = biz.business_category ?? biz.categories?.[0] ?? null;
    const fromTemplate = opts.preview && opts.template ? docFromTemplate(opts.template) : null;
    const doc = cleanDoc(fromTemplate ?? (opts.preview ? site.draft ?? site.live : site.live) ?? firstDocFor(category));

    const id = String(biz._id);
    // Reviews are keyed by whatever the reviewer's page sent: the id, the slug or a slug of the name.
    const reviewKeys = [...new Set([id, biz.slug, String(biz.business_name ?? "").toLowerCase().replace(/[^a-z0-9]/g, "")].filter(Boolean))];
    const [hours, reviews, team, booking] = await Promise.all([
      OperatingHours.findOne({ business_id: biz._id }).lean<any>(),
      Review.find({ business_id: { $in: reviewKeys }, hidden: { $ne: true } })
        .sort({ _id: -1 })
        .limit(24)
        .populate("user", "name first_name last_name")
        .lean<any[]>(),
      Employee.find({ business_id: id, is_active: true }).select("full_name job_title employee_photo bio").limit(24).lean<any[]>(),
      biz.booking_model === "listed" ? Promise.resolve(null) : loadEmbedData(biz.slug ?? slug),
    ]);

    const photos = [biz.image, ...(biz.venue_images ?? []), ...(biz.portfolio_images ?? [])].filter(
      (u: unknown): u is string => typeof u === "string" && u.startsWith("https://"),
    );

    const reviewer = (u: any) => {
      const first = (u?.first_name || u?.name || "").trim().split(/\s+/)[0];
      const last = (u?.last_name || "").trim();
      return first ? `${first}${last ? ` ${last[0]}.` : ""}` : "A customer";
    };

    return {
      slug: biz.slug ?? slug,
      published,
      url: siteUrlFor(biz.slug ?? slug, site.domain) ?? freeSiteUrl(biz.slug ?? slug),
      doc,
      business: {
        name: biz.business_name ?? "",
        category,
        about: biz.about ?? "",
        city: biz.city_name || (typeof biz.city === "string" ? biz.city.replace(/^\w/, (c: string) => c.toUpperCase()) : ""),
        address: biz.location ?? "",
        lat: typeof biz.latitude === "number" ? biz.latitude : null,
        lng: typeof biz.longitude === "number" ? biz.longitude : null,
        phone: biz.phone_number ?? "",
        email: biz.email ?? "",
        instagram: biz.instagram ?? "",
        parking: biz.parking_note ?? "",
        logo: typeof biz.image === "string" && biz.image.startsWith("https://") ? biz.image : null,
        photos,
        rating: typeof biz.rating_avg === "number" ? Math.round(biz.rating_avg * 10) / 10 : null,
        reviewCount: Number(biz.review_count) || 0,
        bookingLink: biz.booking_model === "listed" && typeof biz.booking_link === "string" ? biz.booking_link : null,
        whaUrl: `https://whaustralia.com/businesses/${encodeURIComponent(biz.slug ?? slug)}`,
      },
      hours: hours
        ? {
            is24_7: !!hours.is24_7,
            days: (hours.schedule ?? []).map((d: any) => ({
              day: String(d.day ?? ""),
              open: !!d.isOpen,
              from: String(d.openTime ?? ""),
              to: String(d.closeTime ?? ""),
            })),
          }
        : null,
      reviews: reviews
        .filter((r) => typeof r.rating === "number")
        .map((r) => ({ name: reviewer(r.user), rating: r.rating, text: String(r.comment ?? "").slice(0, 600) })),
      team: team.map((m) => ({
        name: m.full_name ?? "",
        title: m.job_title ?? "",
        image: typeof m.employee_photo === "string" && m.employee_photo.startsWith("https://") ? m.employee_photo : null,
        bio: typeof m.bio === "string" ? m.bio.slice(0, 300) : "",
      })),
      booking: booking && !("unavailable" in booking) ? booking : null,
    };
  } catch (err) {
    console.error(`loadSite(${slug}) failed`, err);
    return null;
  }
}
