"use client";
import { useMutation } from "@tanstack/react-query";
import { Post, PATCH, Delete } from "@/lib/client-fetch";
import { useFetcher } from "@/lib/generic.service";
import { ApiResponseType } from "./apitypes";
import { BlogType } from "./blog.service";

export type BlogInput = {
  title: string;
  excerpt: string;
  content: string;
  coverImage: string;
  category: string;
  tags: string[];
  status: "draft" | "published";
  seo_description?: string;
  seo_keywords?: string[];
};

export type UploadImageResponse = {
  status: number;
  message: string | null;
  error: string | null;
  data: { url: string };
};

export const useSuperAdminGetAllBlogs = () => {
  return useFetcher<ApiResponseType<BlogType[]>>(
    ["getsuperadminblogs"],
    null,
    `/api/super-admin/blog`,
  );
};

export const useSuperAdminGetBlog = (id: string) => {
  return useFetcher<ApiResponseType<BlogType>>(
    ["getsuperadminblog", id],
    null,
    `/api/super-admin/blog/${id}`,
    !!id,
  );
};

export const useCreateBlog = () => {
  return useMutation<ApiResponseType<BlogType>, any, BlogInput>({
    mutationKey: ["createBlog"],
    mutationFn: (data: BlogInput) =>
      Post<BlogInput, ApiResponseType<BlogType>>({
        url: "/api/super-admin/blog",
        data,
      }),
  });
};

export const useUpdateBlog = () => {
  return useMutation<ApiResponseType<BlogType>, any, BlogInput & { id: string }>({
    mutationKey: ["updateBlog"],
    mutationFn: ({ id, ...data }: BlogInput & { id: string }) =>
      PATCH<BlogInput, ApiResponseType<BlogType>>({
        url: `/api/super-admin/blog/${id}`,
        data,
      }),
  });
};

export const useDeleteBlog = () => {
  return useMutation<ApiResponseType<{ id: string }>, any, { id: string }>({
    mutationKey: ["deleteBlog"],
    mutationFn: ({ id }: { id: string }) =>
      Delete<ApiResponseType<{ id: string }>>({
        url: `/api/super-admin/blog/${id}`,
      }),
  });
};

export const useUploadBlogImage = () => {
  return useMutation<UploadImageResponse, any, FormData>({
    mutationKey: ["uploadBlogImage"],
    mutationFn: (data: FormData) =>
      Post<FormData, UploadImageResponse>({
        url: "/api/super-admin/blog/upload-image",
        data,
      }),
  });
};
