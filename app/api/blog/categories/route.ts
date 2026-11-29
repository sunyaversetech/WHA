import { NextResponse } from "next/server";
import { getBlogCategoriesData } from "@/server/lib/getBlogCategories";

export async function GET() {
  try {
    const data = await getBlogCategoriesData();
    return NextResponse.json(data);
  } catch (error: any) {
    return NextResponse.json(
      { status: 500, message: null, error: error.message, data: [] },
      { status: 500 },
    );
  }
}
