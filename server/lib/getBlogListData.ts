import { connectToDb } from "@/lib/db";
import { Blog } from "@/server/models/Blog.model";
import { PUBLIC_USER_SUMMARY_FIELDS } from "@/server/lib/publicUserFields";
import {
  normalizeBlogParams,
  type BlogQueryParams,
} from "@/lib/queries/blog-query";

function escapeRegex(text: string) {
  return text.replace(/[-/\\^$*+?.()|[\]{}]/g, "\\$&");
}

// Extracted so the same query can be called directly from app/blog/page.tsx
// for server-side prefetch, without an HTTP round-trip to our own API route
// — same reasoning as getBusinessListData.ts.
export async function getBlogListData(rawParams: BlogQueryParams) {
  await connectToDb();

  const normalized = normalizeBlogParams(rawParams);
  const page = Math.max(1, parseInt(normalized.page, 10) || 1);
  const per_page = Math.max(
    1,
    Math.min(24, parseInt(normalized.per_page, 10) || 9),
  );
  const category = normalized.category.trim();
  const search = normalized.search.trim();
  const skip = (page - 1) * per_page;

  const filter: any = { status: "published" };
  if (category && category !== "all") filter.category = category;
  if (search) {
    const safe = escapeRegex(search);
    filter.$or = [
      { title: { $regex: safe, $options: "i" } },
      { excerpt: { $regex: safe, $options: "i" } },
      { tags: { $regex: safe, $options: "i" } },
    ];
  }

  const [blogs, total] = await Promise.all([
    Blog.find(filter)
      .select("-content")
      .populate("author", PUBLIC_USER_SUMMARY_FIELDS)
      .sort({ publishedAt: -1 })
      .skip(skip)
      .limit(per_page)
      .lean(),
    Blog.countDocuments(filter),
  ]);

  return {
    status: 200,
    message: "Blogs retrieved successfully",
    error: null,
    data: blogs,
    pagination: {
      total_number: total,
      count: blogs.length,
      per_page: String(per_page),
      current_page: page,
      last_page: Math.max(1, Math.ceil(total / per_page)),
    },
  };
}
