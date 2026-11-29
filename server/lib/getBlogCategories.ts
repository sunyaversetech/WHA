import { connectToDb } from "@/lib/db";
import { Blog } from "@/server/models/Blog.model";

export async function getBlogCategoriesData() {
  await connectToDb();
  const categories = await Blog.distinct("category", { status: "published" });
  return {
    status: 200,
    message: "Categories retrieved successfully",
    error: null,
    data: categories.filter(Boolean).sort(),
  };
}
