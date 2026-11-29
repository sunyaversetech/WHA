"use client";

import Image from "next/image";
import Link from "next/link";
import { motion } from "framer-motion";
import { CalendarDays } from "lucide-react";
import { BlogType } from "@/services/blog.service";
import { readingTimeFromHtml } from "./reading-time";

export default function BlogCard({
  blog,
  index = 0,
  priority = false,
}: {
  blog: BlogType;
  index?: number;
  priority?: boolean;
}) {
  const date = blog.publishedAt || blog.created_at;
  const dateLabel = date
    ? new Intl.DateTimeFormat("en-AU", { day: "numeric", month: "short", year: "numeric" }).format(
        new Date(date),
      )
    : "";

  return (
    <motion.article
      initial={{ opacity: 0, y: 24 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-40px" }}
      transition={{ duration: 0.45, delay: Math.min(index, 6) * 0.06, ease: "easeOut" }}
      className="group flex flex-col">
      <Link href={`/blog/${blog.slug}`} className="flex flex-col">
        <div className="relative aspect-[16/10] w-full overflow-hidden rounded-2xl bg-muted">
          <Image
            src={blog.coverImage || "/placeholder.svg"}
            alt={blog.title}
            fill
            priority={priority}
            sizes="(max-width: 768px) 100vw, (max-width: 1280px) 50vw, 400px"
            className="object-cover transition-transform duration-500 group-hover:scale-[1.04]"
          />
          {blog.category && (
            <span className="absolute left-3 top-3 rounded-full bg-background/90 px-3 py-1 text-xs font-semibold text-primary shadow-sm backdrop-blur">
              {blog.category}
            </span>
          )}
        </div>
        <div className="pt-4">
          <h3 className="line-clamp-2 text-lg font-semibold leading-snug text-foreground transition-colors group-hover:text-secondary">
            {blog.title}
          </h3>
          <p className="mt-1.5 line-clamp-2 text-sm leading-relaxed text-muted-foreground">
            {blog.excerpt}
          </p>
          <div className="mt-3 flex items-center gap-3 text-xs text-muted-foreground">
            <span className="flex items-center gap-1.5">
              <CalendarDays size={13} />
              {dateLabel}
            </span>
            {blog.content && (
              <>
                <span>•</span>
                <span>{readingTimeFromHtml(blog.content)} min read</span>
              </>
            )}
          </div>
        </div>
      </Link>
    </motion.article>
  );
}
