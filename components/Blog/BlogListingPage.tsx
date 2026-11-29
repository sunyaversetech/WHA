"use client";

import { useRouter, useSearchParams } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import { motion } from "framer-motion";
import { ChevronLeft, ChevronRight, Newspaper, Search } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { useGetBlogCategories, useGetBlogs } from "@/services/blog.service";
import BlogCard from "./BlogCard";

export default function BlogListingPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10));
  const category = searchParams.get("category") || "all";

  const { data, isLoading } = useGetBlogs();
  const { data: categoriesRes } = useGetBlogCategories();
  const categories = categoriesRes?.data ?? [];

  const blogs = data?.data ?? [];
  const pagination = data?.pagination;
  const isFirstPageAllCategories = page === 1 && category === "all";
  const featured = isFirstPageAllCategories ? blogs[0] : null;
  const gridBlogs = featured ? blogs.slice(1) : blogs;

  const updateParams = (next: Record<string, string>) => {
    const params = new URLSearchParams(searchParams.toString());
    Object.entries(next).forEach(([key, value]) => {
      if (value) params.set(key, value);
      else params.delete(key);
    });
    router.push(`/blog?${params.toString()}`, { scroll: false });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <div className="min-h-screen bg-background">
      {/* Hero */}
      <div
        className="relative overflow-hidden px-6 pb-16 pt-28 text-center sm:pt-36"
        style={{
          background:
            "linear-gradient(135deg, var(--wha-navy) 0%, var(--wha-blue-dark) 60%, var(--wha-blue) 100%)",
        }}>
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5 }}
          className="relative z-10 mx-auto max-w-2xl">
          <span className="mb-4 inline-flex items-center gap-2 rounded-full bg-white/10 px-4 py-1.5 text-xs font-semibold uppercase tracking-wide text-white/90">
            <Newspaper size={14} />
            WHA Blog
          </span>
          <h1 className="text-3xl font-bold tracking-tight text-white sm:text-5xl">
            Stories, guides and local insight
          </h1>
          <p className="mx-auto mt-4 max-w-xl text-base text-white/80">
            Tips for finding great local businesses, planning events, and making the most
            of what&apos;s happening around Australia.
          </p>
        </motion.div>
      </div>

      <div className="mx-auto max-w-6xl px-6 py-10 sm:py-14">
        {/* Category pills */}
        {categories.length > 0 && (
          <div className="mb-10 flex flex-wrap items-center justify-center gap-2">
            <button
              onClick={() => updateParams({ category: "", page: "" })}
              className={`rounded-full px-4 py-1.5 text-sm font-medium transition-colors ${
                category === "all"
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted text-muted-foreground hover:bg-muted/70"
              }`}>
              All
            </button>
            {categories.map((c) => (
              <button
                key={c}
                onClick={() => updateParams({ category: c, page: "" })}
                className={`rounded-full px-4 py-1.5 text-sm font-medium capitalize transition-colors ${
                  category === c
                    ? "bg-primary text-primary-foreground"
                    : "bg-muted text-muted-foreground hover:bg-muted/70"
                }`}>
                {c}
              </button>
            ))}
          </div>
        )}

        {isLoading ? (
          <div className="grid grid-cols-1 gap-x-8 gap-y-12 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i}>
                <Skeleton className="aspect-[16/10] w-full rounded-2xl" />
                <Skeleton className="mt-4 h-5 w-4/5 rounded" />
                <Skeleton className="mt-2 h-4 w-3/5 rounded" />
              </div>
            ))}
          </div>
        ) : blogs.length === 0 ? (
          <div className="flex flex-col items-center py-24 text-center">
            <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-muted">
              <Search size={24} className="text-muted-foreground" />
            </div>
            <p className="text-lg font-semibold text-foreground">No posts yet</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Check back soon for new stories.
            </p>
          </div>
        ) : (
          <>
            {/* Featured post */}
            {featured && (
              <motion.div
                initial={{ opacity: 0, y: 24 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.5 }}
                className="mb-14">
                <Link
                  href={`/blog/${featured.slug}`}
                  className="group grid grid-cols-1 gap-6 overflow-hidden rounded-3xl border border-border lg:grid-cols-2">
                  <div className="relative aspect-[16/10] lg:aspect-auto">
                    <Image
                      src={featured.coverImage || "/placeholder.svg"}
                      alt={featured.title}
                      fill
                      priority
                      sizes="(max-width: 1024px) 100vw, 50vw"
                      className="object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                    />
                  </div>
                  <div className="flex flex-col justify-center p-6 sm:p-10">
                    <span className="mb-3 inline-flex w-fit items-center rounded-full bg-accent px-3 py-1 text-xs font-semibold text-accent-foreground">
                      Featured • {featured.category}
                    </span>
                    <h2 className="text-2xl font-bold leading-tight text-foreground transition-colors group-hover:text-secondary sm:text-3xl">
                      {featured.title}
                    </h2>
                    <p className="mt-3 line-clamp-3 text-base text-muted-foreground">
                      {featured.excerpt}
                    </p>
                    <span className="mt-5 inline-flex items-center gap-1 text-sm font-semibold text-secondary">
                      Read article
                      <ChevronRight size={16} />
                    </span>
                  </div>
                </Link>
              </motion.div>
            )}

            {/* Grid */}
            <div className="grid grid-cols-1 gap-x-8 gap-y-12 sm:grid-cols-2 lg:grid-cols-3">
              {gridBlogs.map((blog, i) => (
                <BlogCard key={blog._id} blog={blog} index={i} />
              ))}
            </div>

            {/* Pagination */}
            {pagination && pagination.last_page > 1 && (
              <div className="mt-16 flex items-center justify-center gap-2">
                <Button
                  variant="outline"
                  size="icon"
                  disabled={page <= 1}
                  onClick={() => updateParams({ page: String(page - 1) })}>
                  <ChevronLeft size={16} />
                </Button>
                {Array.from({ length: pagination.last_page }).map((_, i) => {
                  const p = i + 1;
                  return (
                    <Button
                      key={p}
                      variant={p === page ? "default" : "outline"}
                      size="icon"
                      onClick={() => updateParams({ page: String(p) })}>
                      {p}
                    </Button>
                  );
                })}
                <Button
                  variant="outline"
                  size="icon"
                  disabled={page >= pagination.last_page}
                  onClick={() => updateParams({ page: String(page + 1) })}>
                  <ChevronRight size={16} />
                </Button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
