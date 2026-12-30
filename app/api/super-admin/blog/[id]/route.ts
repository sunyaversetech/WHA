import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { connectToDb } from "@/lib/db";
import { Blog } from "@/server/models/Blog.model";
import { isBlogAdmin } from "@/server/lib/blogAuth";
import { PUBLIC_USER_SUMMARY_FIELDS } from "@/server/lib/publicUserFields";
import { recordAudit } from "@/server/lib/audit";
import { sessionActor } from "@/server/lib/auditActor";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, { params }: RouteContext) {
  try {
    const session = await getServerSession(authOptions);
    if (!isBlogAdmin(session)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    await connectToDb();
    const { id } = await params;
    const blog = await Blog.findById(id).populate(
      "author",
      PUBLIC_USER_SUMMARY_FIELDS,
    );

    if (!blog) {
      return NextResponse.json({ error: "Blog not found" }, { status: 404 });
    }

    return NextResponse.json({
      status: 200,
      message: "Blog retrieved successfully",
      error: null,
      data: blog,
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest, { params }: RouteContext) {
  try {
    const session = await getServerSession(authOptions);
    if (!isBlogAdmin(session)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    await connectToDb();
    const { id } = await params;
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

    const existing = await Blog.findById(id);
    if (!existing) {
      return NextResponse.json({ error: "Blog not found" }, { status: 404 });
    }

    if (title !== undefined) existing.title = title;
    if (excerpt !== undefined) existing.excerpt = excerpt;
    if (content !== undefined) existing.content = content;
    if (coverImage !== undefined) existing.coverImage = coverImage;
    if (category !== undefined) existing.category = category || "General";
    if (Array.isArray(tags)) existing.tags = tags;
    if (seo_description !== undefined) existing.seo_description = seo_description;
    if (Array.isArray(seo_keywords)) existing.seo_keywords = seo_keywords;

    if (status !== undefined) {
      const nextStatus = status === "published" ? "published" : "draft";
      if (nextStatus === "published" && existing.status !== "published") {
        existing.publishedAt = new Date();
      }
      existing.status = nextStatus;
    }

    await existing.save();
    await recordAudit(sessionActor(session!), {
      area: "content",
      action: "blog.update",
      target: { type: "blog", id: String(existing._id), label: existing.title ?? null },
      summary: `Changed the blog post ${existing.title} (${existing.status})`,
      details: { changed: Object.keys(body ?? {}).slice(0, 20), status: existing.status },
    });

    return NextResponse.json({
      status: 200,
      message: "Blog updated successfully",
      error: null,
      data: existing,
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }
}

export async function DELETE(req: NextRequest, { params }: RouteContext) {
  try {
    const session = await getServerSession(authOptions);
    if (!isBlogAdmin(session)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    await connectToDb();
    const { id } = await params;
    const deleted = await Blog.findByIdAndDelete(id);
    if (deleted) {
      await recordAudit(sessionActor(session!), {
        area: "content",
        action: "blog.delete",
        target: { type: "blog", id: String(deleted._id), label: deleted.title ?? null },
        summary: `Deleted the blog post ${deleted.title || "(no title)"}`,
        details: { status: deleted.status ?? null, slug: deleted.slug ?? null },
      });
    }

    return NextResponse.json({
      status: 200,
      message: "Blog deleted successfully",
      error: null,
      data: { id },
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
