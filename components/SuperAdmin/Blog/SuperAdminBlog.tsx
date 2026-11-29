"use client";

import Link from "next/link";
import { useSession } from "next-auth/react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useSuperAdminGetAllBlogs } from "@/services/super-admin-blog.service";
import { BLOG_ADMIN_EMAIL } from "@/lib/constants/blog";
import BlogDataTable from "./BlogDataTable";

const SuperAdminBlog = () => {
  const { data: session } = useSession();
  const { data } = useSuperAdminGetAllBlogs();

  const isBlogOwner = session?.user?.email?.toLowerCase() === BLOG_ADMIN_EMAIL;

  return (
    <div className="p-6">
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Blog Management</h1>
          <p className="text-gray-500 text-sm">
            Write and publish SEO blog posts for the public site.
          </p>
        </div>
        {isBlogOwner && (
          <Button asChild>
            <Link href="/super-admin/blogs/new">
              <Plus className="mr-1 h-4 w-4" />
              New post
            </Link>
          </Button>
        )}
      </div>

      {!isBlogOwner ? (
        <div className="rounded-xl border border-dashed border-border p-8 text-center text-muted-foreground">
          Only the blog owner account can manage blog posts.
        </div>
      ) : data ? (
        <BlogDataTable data={data.data} />
      ) : (
        <div className="flex justify-center p-12">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
        </div>
      )}
    </div>
  );
};

export default SuperAdminBlog;
