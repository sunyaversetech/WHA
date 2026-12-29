import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { connectToDb } from "@/lib/db";
import { Blog } from "@/server/models/Blog.model";
import { isBlogAdmin } from "@/server/lib/blogAuth";
import { generateSlug } from "@/server/lib/slug";
import { PUBLIC_USER_SUMMARY_FIELDS } from "@/server/lib/publicUserFields";
import { recordAudit } from "@/server/lib/audit";
import { sessionActor } from "@/server/lib/auditActor";

export async function GET() {
  try {
    const session = await getServerSession(authOptions);
    if (!isBlogAdmin(session)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    await connectToDb();
    const blogs = await Blog.find()
      .select("-content")
      .populate("author", PUBLIC_USER_SUMMARY_FIELDS)
      .sort({ created_at: -1 })
      .lean();

    return NextResponse.json({
      status: 200,
      message: "Blogs retrieved successfully",
      error: null,
      data: blogs,
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!isBlogAdmin(session)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    await connectToDb();
    const body = await req.json();
    const {
      title,
      excerpt,
      content,
      coverImage,
      category,
      tags,
      status,
      seo_description,
      seo_keywords,
    } = body;

    if (!title || !content || !coverImage) {
      return NextResponse.json(
        { error: "Title, content and cover image are required" },
        { status: 400 },
      );
    }

    const baseSlug = generateSlug(title);
    let slug = baseSlug;
    let suffix = 1;
    while (await Blog.exists({ slug })) {
      slug = `${baseSlug}${++suffix}`;
    }

    const blog = await Blog.create({
      title,
      slug,
      excerpt,
      content,
      coverImage,
      category: category || "General",
      tags: Array.isArray(tags) ? tags : [],
      status: status === "published" ? "published" : "draft",
      seo_description,
      seo_keywords: Array.isArray(seo_keywords) ? seo_keywords : [],
      author: (session!.user as any).id,
      publishedAt: status === "published" ? new Date() : undefined,
    });

    await recordAudit(sessionActor(session!), {
      area: "content",
      action: "blog.create",
      target: { type: "blog", id: String(blog._id), label: blog.title ?? null },
      summary: `Created the blog post ${blog.title} (${blog.status})`,
      details: { status: blog.status, slug: blog.slug },
    });
    return NextResponse.json(
      { status: 201, message: "Blog created successfully", error: null, data: blog },
      { status: 201 },
    );
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }
}
