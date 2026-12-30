import mongoose from "mongoose";
import { Review } from "@/server/models/Review.model";
import ContentReport, { type ReportTarget } from "@/server/models/ContentReport.model";
import Business from "@/server/models/Business.model";
import Event from "@/server/models/Event.model";
import User from "@/server/models/Auth.model";
import Booking from "@/server/models/Booking.model";
import { resolveBusinessBySlugOrId } from "@/lib/resolve-business";
import { refreshBusinessRating } from "./businessRating";
import { notifyUser } from "./notify";

// Reports of reviews, businesses and events ("Reviews & reports" in the admin
// console), and hiding or removing a review.

export const isOid = (v: unknown): v is string => typeof v === "string" && /^[a-f0-9]{24}$/i.test(v);
const iso = (d: unknown) => (d ? new Date(d as string | Date).toISOString() : null);
const displayName = (u: any) => u?.name || [u?.first_name, u?.last_name].filter(Boolean).join(" ") || null;

/** How many reports one person may make in a day. */
export const REPORTS_PER_DAY = 20;

/**
 * Delete a review and recount its business's rating. The one place a review
 * is deleted: POST /api/review/delete/[id] (the author or an admin) and the
 * admin console's "Remove" both call it.
 */
export async function deleteReview(review: { _id: unknown; business_id: unknown }): Promise<void> {
  await Review.findByIdAndDelete(review._id);
  await refreshBusinessRating(review.business_id);
}

/** The business a review's business_id points at. It may be an id, a slug, a slug of the name, or an event's id. */
async function businessOfReview(key: unknown): Promise<{ id: string; name: string | null } | null> {
  const k = String(key ?? "");
  if (!k) return null;
  if (isOid(k)) {
    const b: any = await Business.findById(k).select("business_name").lean();
    if (b) return { id: String(b._id), name: b.business_name ?? null };
    const e: any = await Event.findById(k).select("user").lean();
    if (e?.user) {
      const eb: any = await Business.findById(e.user).select("business_name").lean();
      if (eb) return { id: String(eb._id), name: eb.business_name ?? null };
    }
    return null;
  }
  const bySlug: any = await Business.findOne({ slug: k }).select("business_name").lean();
  if (bySlug) return { id: String(bySlug._id), name: bySlug.business_name ?? null };
  const b: any = await resolveBusinessBySlugOrId(k);
  return b?._id ? { id: String(b._id), name: b.business_name ?? null } : null;
}

export type ResolvedTarget = {
  target_id: string;
  business_id: string | null;
  /** The account that wrote it (reviews). */
  author_id: string | null;
  snapshot: { text: string | null; rating: number | null; author_id: string | null; author_name: string | null; title: string | null };
};

/** The thing being reported, or null when it doesn't exist (a hidden review counts as not there). */
export async function resolveReportTarget(type: ReportTarget, id: string): Promise<ResolvedTarget | null> {
  if (type === "review") {
    if (!isOid(id)) return null;
    const r: any = await Review.findOne({ _id: id, hidden: { $ne: true } }).lean();
    if (!r) return null;
    const [author, business]: [any, Awaited<ReturnType<typeof businessOfReview>>] = await Promise.all([
      User.findById(r.user).select("name first_name last_name").lean(),
      businessOfReview(r.business_id),
    ]);
    return {
      target_id: String(r._id),
      business_id: business?.id ?? null,
      author_id: String(r.user),
      snapshot: { text: r.comment ?? null, rating: r.rating ?? null, author_id: String(r.user), author_name: displayName(author), title: business?.name ?? null },
    };
  }
  if (type === "business") {
    const b: any = isOid(id)
      ? await Business.findById(id).select("business_name").lean()
      : await Business.findOne({ slug: id }).select("business_name").lean();
    if (!b) return null;
    return { target_id: String(b._id), business_id: String(b._id), author_id: null, snapshot: { text: null, rating: null, author_id: null, author_name: null, title: b.business_name ?? null } };
  }
  if (!isOid(id)) return null;
  const e: any = await Event.findById(id).select("title user").lean();
  if (!e) return null;
  return {
    target_id: String(e._id),
    business_id: e.user ? String(e.user) : null,
    author_id: null,
    snapshot: { text: null, rating: null, author_id: null, author_name: null, title: e.title ?? null },
  };
}

// ── Admin rows ─────────────────────────────────────────────────────────────

export type ReportRow = Awaited<ReturnType<typeof reportRows>>[number];

/** A page of reports with what was reported, who wrote it and their history. */
export async function reportRows(reports: any[]) {
  if (!reports.length) return [];
  const oid = (s: string) => new mongoose.Types.ObjectId(s);
  const reviewIds = [...new Set(reports.filter((r) => r.target_type === "review" && isOid(r.target_id)).map((r) => r.target_id as string))];
  const eventIds = [...new Set(reports.filter((r) => r.target_type === "event" && isOid(r.target_id)).map((r) => r.target_id as string))];
  const bizIds = [...new Set(reports.map((r) => r.business_id).filter((b) => isOid(b)))] as string[];

  const [reviews, events, businesses, totals] = await Promise.all([
    reviewIds.length ? Review.find({ _id: { $in: reviewIds } }).select("business_id user rating comment hidden hidden_reason hidden_at created_at").lean<any[]>() : [],
    eventIds.length ? Event.find({ _id: { $in: eventIds } }).select("title").lean<any[]>() : [],
    bizIds.length ? Business.find({ _id: { $in: bizIds } }).select("business_name image isblocked status").lean<any[]>() : [],
    // Every report of each thing on this page, open or done.
    ContentReport.aggregate([
      { $match: { $or: reports.map((r) => ({ target_type: r.target_type, target_id: r.target_id })) } },
      { $group: { _id: { t: "$target_type", id: "$target_id" }, n: { $sum: 1 }, open: { $sum: { $cond: [{ $eq: ["$status", "open"] }, 1, 0] } } } },
    ]),
  ]);
  const reviewById = new Map(reviews.map((r) => [String(r._id), r]));
  const eventById = new Map(events.map((e) => [String(e._id), e]));
  const bizById = new Map(businesses.map((b) => [String(b._id), b]));
  const countOf = new Map<string, { n: number; open: number }>(totals.map((t: any) => [`${t._id.t}:${t._id.id}`, { n: t.n, open: t.open }]));

  // Authors: the live review's, or the one kept when it was reported.
  const authorOf = (r: any): string | null => {
    if (r.target_type !== "review") return null;
    const live = reviewById.get(String(r.target_id));
    const id = live ? String(live.user) : r.snapshot?.author_id ?? null;
    return isOid(id) ? id : null;
  };
  const authorIds = [...new Set(reports.map(authorOf).filter((a): a is string => !!a))];
  const peopleIds = [...new Set([...authorIds, ...reports.map((r) => String(r.reporter_id))])].filter((x) => isOid(x));

  const [people, reviewCounts, removedBefore, completed] = await Promise.all([
    User.find({ _id: { $in: peopleIds } }).select("name first_name last_name email image isblocked").lean<any[]>(),
    authorIds.length
      ? Review.aggregate([
          { $match: { user: { $in: authorIds.map(oid) } } },
          { $group: { _id: "$user", n: { $sum: 1 }, hidden: { $sum: { $cond: [{ $eq: ["$hidden", true] }, 1, 0] } } } },
        ])
      : [],
    // Reviews of theirs an admin removed after a report (one per review).
    authorIds.length
      ? ContentReport.aggregate([
          { $match: { target_type: "review", outcome: "removed", "snapshot.author_id": { $in: authorIds } } },
          { $group: { _id: { a: "$snapshot.author_id", id: "$target_id" } } },
          { $group: { _id: "$_id.a", n: { $sum: 1 } } },
        ])
      : [],
    authorIds.length && bizIds.length
      ? Booking.find({ user_id: { $in: authorIds.map(oid) }, business_id: { $in: bizIds }, status: "completed" }).select("user_id business_id").lean<any[]>()
      : [],
  ]);
  const personById = new Map(people.map((u) => [String(u._id), u]));
  const reviewCountOf = new Map<string, { n: number; hidden: number }>(reviewCounts.map((c: any) => [String(c._id), { n: c.n, hidden: c.hidden }]));
  const removedOf = new Map<string, number>(removedBefore.map((c: any) => [String(c._id), c.n]));
  const hasCompleted = new Set(completed.map((b) => `${b.user_id}:${b.business_id}`));

  return reports.map((r) => {
    const reporter = personById.get(String(r.reporter_id));
    const live = r.target_type === "review" ? reviewById.get(String(r.target_id)) : null;
    const event = r.target_type === "event" ? eventById.get(String(r.target_id)) : null;
    const b = r.business_id ? bizById.get(String(r.business_id)) : null;
    const authorId = authorOf(r);
    const author = authorId ? personById.get(authorId) : null;
    const counts = countOf.get(`${r.target_type}:${r.target_id}`) ?? { n: 1, open: r.status === "open" ? 1 : 0 };
    const history = authorId ? reviewCountOf.get(authorId) ?? { n: 0, hidden: 0 } : null;

    return {
      id: String(r._id),
      target_type: r.target_type as ReportTarget,
      target_id: String(r.target_id),
      content:
        r.target_type === "review"
          ? {
              kind: "review" as const,
              // False when the review has been deleted; text and rating are then as they were when reported.
              exists: !!live,
              text: (live?.comment ?? r.snapshot?.text ?? null) as string | null,
              rating: (live?.rating ?? r.snapshot?.rating ?? null) as number | null,
              hidden: !!live?.hidden,
              hidden_reason: (live?.hidden_reason ?? null) as string | null,
              written_at: iso(live?.created_at),
            }
          : {
              kind: r.target_type as "business" | "event",
              exists: r.target_type === "business" ? !!b : !!event,
              name: ((r.target_type === "business" ? b?.business_name : event?.title) ?? r.snapshot?.title ?? null) as string | null,
              // Businesses only: events have no block switch.
              blocked: r.target_type === "business" ? !!b?.isblocked : false,
            },
      business: b ? { id: String(b._id), name: (b.business_name ?? null) as string | null, image: (b.image ?? null) as string | null } : null,
      reason: r.reason as string,
      note: (r.note ?? null) as string | null,
      reporter: reporter
        ? { id: String(reporter._id), name: displayName(reporter) as string | null, email: (reporter.email ?? null) as string | null, image: (reporter.image ?? null) as string | null }
        : null,
      // Reports of this same review or listing, from anyone.
      reports_count: counts.n,
      open_reports: counts.open,
      // Reviews only. Null for a listing, or when the account is gone.
      author: authorId
        ? {
            id: authorId,
            name: (author ? displayName(author) : r.snapshot?.author_name ?? null) as string | null,
            email: (author?.email ?? null) as string | null,
            account_exists: !!author,
            blocked: !!author?.isblocked,
            reviews_total: history?.n ?? 0,
            reviews_hidden: history?.hidden ?? 0,
            reviews_removed: removedOf.get(authorId) ?? 0,
          }
        : null,
      // Reviews only: the author has a completed booking with this business. Null when it can't be checked.
      verified_booking: r.target_type === "review" && authorId && b ? hasCompleted.has(`${authorId}:${b._id}`) : null,
      status: r.status as "open" | "done",
      outcome: (r.outcome ?? null) as "kept" | "hidden" | "removed" | null,
      handled_by: (r.handled_by_name ?? null) as string | null,
      handled_at: iso(r.handled_at),
      admin_note: (r.admin_note ?? null) as string | null,
      created_at: iso(r.created_at) as string,
    };
  });
}

// ── Actions ────────────────────────────────────────────────────────────────

type Admin = { adminId: string; name: string; email: string };

/** Close every open report of one thing with the same outcome. Returns how many were closed. */
export async function closeReports(
  target: { type: ReportTarget; id: string },
  admin: Admin,
  outcome: "kept" | "hidden" | "removed" | null,
  note: string | null,
): Promise<number> {
  const res = await ContentReport.updateMany(
    { target_type: target.type, target_id: target.id, status: "open" },
    {
      $set: {
        status: "done",
        outcome,
        handled_by: admin.adminId,
        handled_by_name: admin.name || admin.email || "WHA admin",
        handled_at: new Date(),
        admin_note: note,
      },
    },
  );
  return res.modifiedCount ?? 0;
}

/** Tell a review's author what happened to it (inbox and push). Never throws. */
export function tellAuthor(authorId: string, title: string, body: string, reviewId: string): Promise<boolean> {
  return notifyUser(authorId, { kind: "review_moderated", title, body, related_id: reviewId });
}
