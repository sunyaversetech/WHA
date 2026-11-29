import { connectToDb } from "@/lib/db";
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { Blog } from "@/server/models/Blog.model";
import { isBlogAdmin } from "@/server/lib/blogAuth";
import { PUBLIC_USER_SUMMARY_FIELDS } from "@/server/lib/publicUserFields";

export async function getBlogBySlugData(slug: string) {
  await connectToDb();
  const session = await getServerSession(authOptions);

  // The blog admin can preview a draft by slug; everyone else only ever
  // sees published posts.
  const filter: any = { slug };
  if (!isBlogAdmin(session)) filter.status = "published";

  const blog: any = await Blog.findOne(filter)
    .populate("author", PUBLIC_USER_SUMMARY_FIELDS)
    .lean();

  if (!blog) return null;

  const related = await Blog.find({
    status: "published",
    category: blog.category,
    _id: { $ne: blog._id },
  })
    .select("-content")
    .populate("author", PUBLIC_USER_SUMMARY_FIELDS)
    .sort({ publishedAt: -1 })
    .limit(3)
    .lean();

  return { ...blog, related };
}
