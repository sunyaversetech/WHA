import { NextRequest, NextResponse } from "next/server";
import { getBlogBySlugData } from "@/server/lib/getBlogBySlug";

type RouteContext = { params: Promise<{ slug: string }> };

export async function GET(req: NextRequest, { params }: RouteContext) {
  try {
    const { slug } = await params;
    const blog = await getBlogBySlugData(slug);

    if (!blog) {
      return NextResponse.json(
        { status: 404, message: "Blog not found", error: "Not found", data: null },
        { status: 404 },
      );
    }

    return NextResponse.json({
      status: 200,
      message: "Blog retrieved successfully",
      error: null,
      data: blog,
    });
  } catch (error: any) {
    return NextResponse.json(
      { status: 500, message: null, error: error.message, data: null },
      { status: 500 },
    );
  }
}
