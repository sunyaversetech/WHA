import Image from "next/image";
import Link from "next/link";
import type { BlogType } from "@/services/blog.service";
import { blogImage, formatBlogDate, toIsoDate } from "./content";
import styles from "./blog.module.css";

// Shared meta line: "Category · 6 min read" (minutes only when known).
export function metaLine(blog: Pick<BlogType, "category">, minutes?: number) {
  return [blog.category, minutes ? `${minutes} min read` : null].filter(Boolean).join(" · ");
}

export function ArrowIcon({ size = 18 }: { size?: number }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round">
      <path d="M5 12h14M13 6l6 6-6 6" />
    </svg>
  );
}

// Tall story card (design: topic grid and "Keep reading").
export default function BlogCard({
  blog,
  minutes,
  headingLevel = "h3",
}: {
  blog: BlogType;
  minutes?: number;
  headingLevel?: "h2" | "h3";
}) {
  const img = blogImage(blog.coverImage);
  const date = blog.publishedAt || blog.created_at;
  const Heading = headingLevel;
  return (
    <article className={`${styles.card} h-[440px] sm:h-[470px]`}>
      <Link
        href={`/blog/${blog.slug}`}
        className="absolute inset-0 flex flex-col p-2.5 text-left text-wha-navy hover:text-wha-navy">
        <span className="relative min-h-0 flex-1 overflow-hidden rounded-[22px] bg-wha-ice">
          <Image
            src={img.src}
            unoptimized={img.unoptimized}
            alt=""
            fill
            sizes="(max-width: 768px) 100vw, (max-width: 1280px) 50vw, 460px"
            className={`${styles.zoom} object-cover`}
          />
        </span>
        <span className="flex flex-col gap-2 px-3 pb-2.5 pt-[18px]">
          <span className="font-label text-[11px] font-semibold uppercase tracking-[1.2px] text-wha-blue-dark">
            {metaLine(blog, minutes)}
          </span>
          <Heading className="line-clamp-2 font-display text-2xl font-extrabold leading-[1.1] tracking-[-0.02em]">
            {blog.title}
          </Heading>
          <span className="text-[13px] text-wha-muted">
            {blog.author?.name || "WHA Team"}
            {date && (
              <>
                {" · "}
                <time dateTime={toIsoDate(date)}>{formatBlogDate(date)}</time>
              </>
            )}
          </span>
        </span>
      </Link>
    </article>
  );
}
