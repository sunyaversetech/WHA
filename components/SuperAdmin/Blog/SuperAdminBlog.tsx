"use client";

import { useMemo, useState } from "react";
import { useSession } from "next-auth/react";
import { Plus } from "lucide-react";
import { useSuperAdminGetAllBlogs } from "@/services/super-admin-blog.service";
import { BLOG_ADMIN_EMAIL } from "@/lib/constants/blog";
import BlogDataTable from "./BlogDataTable";
import {
  BtnLink,
  FilterTabs,
  LoadingState,
  PageHeader,
  SearchField,
  TableCard,
} from "../console/ui";

type Tab = "all" | "published" | "draft";

const SuperAdminBlog = () => {
  const { data: session } = useSession();
  const { data } = useSuperAdminGetAllBlogs();
  const [tab, setTab] = useState<Tab>("all");
  const [q, setQ] = useState("");

  const isBlogOwner = session?.user?.email?.toLowerCase() === BLOG_ADMIN_EMAIL;
  const posts = useMemo(() => data?.data ?? [], [data]);
  const term = q.trim().toLowerCase();
  const rows = posts.filter(
    (b) =>
      (tab === "all" || b.status === tab) &&
      (!term || [b.title, b.category, ...(b.tags ?? [])].some((v) => v?.toLowerCase().includes(term))),
  );

  return (
    <>
      <PageHeader
        title="Blog"
        sub="Write and publish SEO blog posts for the public site."
        actions={
          isBlogOwner ? (
            <BtnLink href="/super-admin/blogs/new" variant="primary">
              <Plus aria-hidden="true" className="h-4 w-4" />
              New post
            </BtnLink>
          ) : null
        }
      />

      {!isBlogOwner ? (
        <div className="rounded-2xl border border-dashed border-wha-line-2 bg-white p-8 text-center text-wha-muted">
          Only the blog owner account can manage blog posts.
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <FilterTabs
              label="Post status"
              tabs={[
                { key: "all", label: "All", count: posts.length },
                { key: "published", label: "Published", count: posts.filter((b) => b.status === "published").length },
                { key: "draft", label: "Drafts", count: posts.filter((b) => b.status === "draft").length },
              ]}
              value={tab}
              onChange={setTab}
            />
            <span className="flex-1" />
            <SearchField value={q} onChange={setQ} label="Search title, category or tag" />
          </div>
          <TableCard label="Blog posts">
            {data ? <BlogDataTable data={rows} /> : <LoadingState label="Loading posts" />}
          </TableCard>
        </>
      )}
    </>
  );
};

export default SuperAdminBlog;
