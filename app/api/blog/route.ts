import { NextRequest, NextResponse } from "next/server";
import { getBlogListData } from "@/server/lib/getBlogListData";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const data = await getBlogListData({
      page: searchParams.get("page"),
      per_page: searchParams.get("per_page"),
      category: searchParams.get("category"),
      search: searchParams.get("search"),
    });
    return NextResponse.json(data);
  } catch (error: any) {
    return NextResponse.json(
      { status: 500, message: null, error: error.message, data: null },
      { status: 500 },
    );
  }
}
