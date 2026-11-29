"use client";
import { useSearchParams } from "next/navigation";
import { useFetcher } from "@/lib/generic.service";
import { ApiResponseType } from "./apitypes";
import { blogQueryKey, normalizeBlogParams } from "@/lib/queries/blog-query";

export type BlogAuthorType = {
  _id: string;
  name: string;
  image?: string;
};

export type BlogType = {
  _id: string;
  title: string;
  slug: string;
  excerpt: string;
  content?: string;
  coverImage: string;
  category: string;
  tags: string[];
  status: "draft" | "published";
  seo_description?: string;
  seo_keywords?: string[];
  author: BlogAuthorType;
  publishedAt?: string;
  created_at: string;
  updated_at: string;
  related?: BlogType[];
};

export const useGetBlogs = () => {
  const searchParams = useSearchParams();
  const params = normalizeBlogParams({
    page: searchParams.get("page"),
    per_page: searchParams.get("per_page"),
    category: searchParams.get("category"),
    search: searchParams.get("search"),
  });
  const qs = new URLSearchParams(
    Object.fromEntries(Object.entries(params).filter(([, v]) => v !== "")),
  ).toString();

  return useFetcher<ApiResponseType<BlogType[]>>(
    blogQueryKey(params),
    null,
    `/api/blog${qs ? `?${qs}` : ""}`,
  );
};

export const useGetBlogCategories = () => {
  return useFetcher<ApiResponseType<string[]>>(
    ["blogCategories"],
    null,
    `/api/blog/categories`,
  );
};

export const useGetBlogBySlug = (slug: string) => {
  return useFetcher<ApiResponseType<BlogType>>(
    ["blog", slug],
    null,
    `/api/blog/${slug}`,
    !!slug,
  );
};
