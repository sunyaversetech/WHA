"use client";

import Image from "next/image";
import Link from "next/link";
import { motion } from "framer-motion";
import { ArrowLeft, CalendarDays, Clock } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Skeleton } from "@/components/ui/skeleton";
import { useGetBlogBySlug } from "@/services/blog.service";
import BlogCard from "./BlogCard";
import { readingTimeFromHtml } from "./reading-time";

export default function BlogDetailPage({ slug }: { slug: string }) {
  const { data, isLoading } = useGetBlogBySlug(slug);
  const blog = data?.data;

  if (isLoading) {
    return (
      <div className="mx-auto max-w-3xl px-6 py-28">
        <Skeleton className="h-6 w-32 rounded" />
        <Skeleton className="mt-6 h-10 w-full rounded" />
        <Skeleton className="mt-3 h-10 w-3/4 rounded" />
        <Skeleton className="mt-8 aspect-[16/9] w-full rounded-2xl" />
      </div>
    );
  }

  if (!blog) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center px-6 text-center">
        <p className="text-xl font-semibold text-foreground">Post not found</p>
        <p className="mt-2 text-muted-foreground">
          This blog post may have been removed or unpublished.
        </p>
        <Link href="/blog" className="mt-6 text-sm font-semibold text-secondary">
          ← Back to blog
        </Link>
      </div>
    );
  }

  const date = blog.publishedAt || blog.created_at;
  const dateLabel = date
    ? new Intl.DateTimeFormat("en-AU", { day: "numeric", month: "long", year: "numeric" }).format(
        new Date(date),
      )
    : "";

  return (
    <article className="min-h-screen bg-background pb-24 pt-20 sm:pt-28">
      <div className="mx-auto max-w-3xl px-6">
        <Link
          href="/blog"
          className="mb-6 inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground">
          <ArrowLeft size={15} />
          Back to blog
        </Link>

        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45 }}>
          <span className="mb-4 inline-flex items-center rounded-full bg-accent px-3 py-1 text-xs font-semibold text-accent-foreground">
            {blog.category}
          </span>
          <h1 className="text-3xl font-bold leading-tight tracking-tight text-foreground sm:text-4xl">
            {blog.title}
          </h1>

          <div className="mt-5 flex items-center gap-3">
            <Avatar className="h-9 w-9">
              <AvatarImage src={blog.author?.image} className="object-cover" />
              <AvatarFallback className="bg-primary text-primary-foreground text-xs">
                {blog.author?.name?.charAt(0)?.toUpperCase() || "W"}
              </AvatarFallback>
            </Avatar>
            <div className="text-sm">
              <p className="font-semibold text-foreground">{blog.author?.name || "WHA Team"}</p>
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <span className="flex items-center gap-1">
                  <CalendarDays size={12} />
                  {dateLabel}
                </span>
                {blog.content && (
                  <span className="flex items-center gap-1">
                    <Clock size={12} />
                    {readingTimeFromHtml(blog.content)} min read
                  </span>
                )}
              </div>
            </div>
          </div>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, scale: 0.98 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.5, delay: 0.1 }}
          className="relative mt-8 aspect-[16/9] w-full overflow-hidden rounded-2xl bg-muted">
          <Image
            src={blog.coverImage || "/placeholder.svg"}
            alt={blog.title}
            fill
            priority
            sizes="(max-width: 768px) 100vw, 768px"
            className="object-cover"
          />
        </motion.div>

        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.5, delay: 0.15 }}
          className="blog-prose mt-10"
          dangerouslySetInnerHTML={{ __html: blog.content || "" }}
        />

        {blog.tags && blog.tags.length > 0 && (
          <div className="mt-10 flex flex-wrap gap-2 border-t border-border pt-6">
            {blog.tags.map((tag) => (
              <span
                key={tag}
                className="rounded-full bg-muted px-3 py-1 text-xs font-medium text-muted-foreground">
                #{tag}
              </span>
            ))}
          </div>
        )}
      </div>

      {blog.related && blog.related.length > 0 && (
        <div className="mx-auto mt-20 max-w-6xl px-6">
          <h2 className="mb-8 text-xl font-bold text-foreground">More to read</h2>
          <div className="grid grid-cols-1 gap-x-8 gap-y-12 sm:grid-cols-2 lg:grid-cols-3">
            {blog.related.map((related, i) => (
              <BlogCard key={related._id} blog={related} index={i} />
            ))}
          </div>
        </div>
      )}
    </article>
  );
}
