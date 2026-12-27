"use client";

import Link from "next/link";
import Image from "next/image";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Pencil, Trash2 } from "lucide-react";
import { BlogType } from "@/services/blog.service";
import { useDeleteBlog, useUpdateBlog } from "@/services/super-admin-blog.service";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { DeleteConfirmDialog } from "@/components/ui/DynamicDeleteButton";
import { EmptyState, Table, Td, Th, THead, Tr, focusRing } from "../console/ui";
import { cn } from "@/lib/utils";

export default function BlogDataTable({ data }: { data: BlogType[] }) {
  const queryClient = useQueryClient();
  const { mutate: deleteBlog, isPending: isDeleting } = useDeleteBlog();
  const { mutate: updateStatus } = useUpdateBlog();

  const invalidate = () =>
    queryClient.invalidateQueries({ queryKey: ["getsuperadminblogs"] });

  const handleStatusChange = (blog: BlogType, status: "draft" | "published") => {
    updateStatus(
      {
        id: blog._id,
        title: blog.title,
        excerpt: blog.excerpt,
        content: blog.content || "",
        coverImage: blog.coverImage,
        category: blog.category,
        tags: blog.tags,
        status,
      },
      {
        onSuccess: () => {
          toast.success(status === "published" ? "Blog published" : "Moved to draft");
          invalidate();
        },
        onError: () => toast.error("Failed to update status"),
      },
    );
  };

  const handleDelete = (id: string) => {
    deleteBlog(
      { id },
      {
        onSuccess: () => {
          toast.success("Blog deleted");
          invalidate();
        },
        onError: () => toast.error("Failed to delete blog"),
      },
    );
  };

  if (data.length === 0) {
    return <EmptyState>No blog posts here.</EmptyState>;
  }

  return (
    <Table>
      <THead>
        <Th first>Post</Th>
        <Th>Category</Th>
        <Th>Created</Th>
        <Th>Status</Th>
        <Th>
          <span className="sr-only">Actions</span>
        </Th>
      </THead>
      <tbody>
        {data.map((blog) => (
          <Tr key={blog._id}>
            <Td first>
              <div className="flex items-center gap-3">
                <div className="relative h-12 w-16 shrink-0 overflow-hidden rounded-lg bg-wha-ice">
                  <Image
                    src={blog.coverImage || "/placeholder.svg"}
                    alt=""
                    fill
                    sizes="64px"
                    className="object-cover"
                  />
                </div>
                <span className="line-clamp-1 max-w-[360px] whitespace-normal font-semibold leading-tight text-wha-navy">
                  {blog.title}
                </span>
              </div>
            </Td>

            <Td className="text-wha-ink-2">{blog.category}</Td>
            <Td className="text-wha-ink-2">{new Date(blog.created_at).toLocaleDateString("en-AU")}</Td>

            <Td>
              <Select
                value={blog.status}
                onValueChange={(v) =>
                  handleStatusChange(blog, v as "draft" | "published")
                }>
                <SelectTrigger className="h-8 w-[130px] rounded-full text-xs" aria-label={`Status of ${blog.title}`}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="published">
                    <div className="flex items-center gap-2">
                      <div className="h-2 w-2 rounded-full bg-[#1C9B52]" />
                      Published
                    </div>
                  </SelectItem>
                  <SelectItem value="draft">
                    <div className="flex items-center gap-2">
                      <div className="h-2 w-2 rounded-full bg-wha-wattle" />
                      Draft
                    </div>
                  </SelectItem>
                </SelectContent>
              </Select>
            </Td>

            <Td last right>
              <div className="flex justify-end gap-2">
                <Link
                  href={`/super-admin/blogs/${blog._id}/edit`}
                  aria-label={`Edit ${blog.title}`}
                  className={cn(
                    "flex h-[34px] w-[34px] items-center justify-center rounded-full bg-[#F2F5FA] text-wha-navy hover:bg-wha-ice",
                    focusRing,
                  )}>
                  <Pencil aria-hidden="true" className="h-3.5 w-3.5" />
                </Link>
                <DeleteConfirmDialog
                  onConfirm={() => handleDelete(blog._id)}
                  text={blog.title}
                  isPending={isDeleting}
                  header={
                    <button
                      type="button"
                      aria-label={`Delete ${blog.title}`}
                      className={cn(
                        "flex h-[34px] w-[34px] items-center justify-center rounded-full bg-[#FEF3F2] text-[#B42318] hover:bg-[#FEE4E2]",
                        focusRing,
                      )}>
                      <Trash2 aria-hidden="true" className="h-3.5 w-3.5" />
                    </button>
                  }
                />
              </div>
            </Td>
          </Tr>
        ))}
      </tbody>
    </Table>
  );
}
