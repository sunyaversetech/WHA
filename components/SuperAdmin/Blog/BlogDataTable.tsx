"use client";

import Link from "next/link";
import Image from "next/image";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Pencil, Trash2 } from "lucide-react";
import { BlogType } from "@/services/blog.service";
import { useDeleteBlog, useUpdateBlog } from "@/services/super-admin-blog.service";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { DeleteConfirmDialog } from "@/components/ui/DynamicDeleteButton";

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
    return (
      <div className="rounded-xl border border-dashed border-border p-12 text-center text-muted-foreground">
        No blog posts yet — create your first one.
      </div>
    );
  }

  return (
    <div className="rounded-md border bg-card">
      <Table>
        <TableHeader className="bg-muted/50">
          <TableRow>
            <TableHead className="w-[320px]">Post</TableHead>
            <TableHead>Category</TableHead>
            <TableHead>Status</TableHead>
            <TableHead className="text-right">Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {data.map((blog) => (
            <TableRow key={blog._id}>
              <TableCell>
                <div className="flex items-center gap-3">
                  <div className="relative h-12 w-16 shrink-0 overflow-hidden rounded-lg bg-muted">
                    <Image
                      src={blog.coverImage || "/placeholder.svg"}
                      alt={blog.title}
                      fill
                      className="object-cover"
                    />
                  </div>
                  <div className="flex flex-col">
                    <span className="line-clamp-1 font-semibold leading-tight">
                      {blog.title}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {new Date(blog.created_at).toLocaleDateString("en-AU")}
                    </span>
                  </div>
                </div>
              </TableCell>

              <TableCell className="text-muted-foreground">{blog.category}</TableCell>

              <TableCell>
                <Select
                  value={blog.status}
                  onValueChange={(v) =>
                    handleStatusChange(blog, v as "draft" | "published")
                  }>
                  <SelectTrigger className="h-8 w-[130px] text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="published">
                      <div className="flex items-center gap-2">
                        <div className="h-2 w-2 rounded-full bg-green-500" />
                        Published
                      </div>
                    </SelectItem>
                    <SelectItem value="draft">
                      <div className="flex items-center gap-2">
                        <div className="h-2 w-2 rounded-full bg-amber-500" />
                        Draft
                      </div>
                    </SelectItem>
                  </SelectContent>
                </Select>
              </TableCell>

              <TableCell className="text-right">
                <div className="flex justify-end gap-2">
                  <Button variant="outline" size="icon" className="h-8 w-8" asChild>
                    <Link href={`/super-admin/blogs/${blog._id}/edit`}>
                      <Pencil className="h-3.5 w-3.5" />
                    </Link>
                  </Button>
                  <DeleteConfirmDialog
                    onConfirm={() => handleDelete(blog._id)}
                    text={blog.title}
                    isPending={isDeleting}
                    header={
                      <Button variant="destructive" size="icon" className="h-8 w-8">
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    }
                  />
                </div>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
