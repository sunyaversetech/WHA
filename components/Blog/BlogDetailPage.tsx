import Image from "next/image";
import Link from "next/link";
import type { BlogType } from "@/services/blog.service";
import { absoluteUrl } from "@/lib/seo";
import BlogCard, { ArrowIcon } from "./BlogCard";
import CopyLinkButton from "./CopyLinkButton";
import { blogImage, formatBlogDate, initialsOf, toIsoDate, type TocItem } from "./content";
import styles from "./blog.module.css";

const WRAP = "mx-auto w-full max-w-[1480px] px-[clamp(20px,4vw,64px)]";
const EYEBROW = "font-label text-xs font-semibold uppercase tracking-[2px]";

// A post is "updated" (and says so) when it was edited more than a day
// after publishing — freshness is a visible trust signal for readers and
// answer engines alike, but not for same-day typo fixes.
function updatedAfterPublish(published?: string, updated?: string) {
  if (!published || !updated) return false;
  return new Date(updated).getTime() - new Date(published).getTime() > 24 * 60 * 60 * 1000;
}

// Story page (design: page === 'post'). Server-rendered: the whole article,
// its table of contents and FAQ are in the HTML on first paint.
export default function BlogDetailPage({
  blog,
  html,
  toc,
  minutes,
}: {
  blog: BlogType;
  html: string;
  toc: TocItem[];
  minutes: number;
}) {
  const published = blog.publishedAt || blog.created_at;
  const updated = updatedAfterPublish(published, blog.updated_at) ? blog.updated_at : undefined;
  const authorName = blog.author?.name || "WHA Team";
  const cover = blogImage(blog.coverImage);
  const url = absoluteUrl(`/blog/${blog.slug}`);
  const related = blog.related ?? [];
  const [nextPost, ...moreRelated] = related;

  return (
    <article className="bg-wha-page pb-10 text-wha-navy" aria-labelledby="post-title">
      <header className={`${WRAP} flex max-w-[1180px] flex-col gap-[22px] pt-[120px] sm:pt-[130px]`}>
        <nav aria-label="Breadcrumb" className={`${styles.word} flex flex-wrap items-center gap-2 text-[13px] font-bold`}>
          <Link
            href="/blog"
            className="inline-flex h-[38px] items-center rounded-full bg-wha-ice-2 px-4 text-wha-navy hover:text-wha-navy">
            ‹ All stories
          </Link>
          {blog.category && (
            <Link
              href={`/blog?${new URLSearchParams({ category: blog.category })}`}
              className="inline-flex h-[38px] items-center rounded-full px-2 capitalize text-wha-muted hover:text-wha-navy">
              {blog.category}
            </Link>
          )}
        </nav>
        <span className={`${styles.word} ${EYEBROW} text-wha-blue-dark`}>
          {[blog.category, `${minutes} min read`].filter(Boolean).join(" · ")}
        </span>
        <h1
          id="post-title"
          className={`${styles.word} ${styles.w2} m-0 font-display text-[clamp(40px,6.6vw,96px)] font-extrabold leading-[0.98] tracking-[-0.045em]`}>
          {blog.title}
        </h1>
        {blog.excerpt && (
          <p className={`${styles.word} ${styles.w3} m-0 max-w-[760px] text-[clamp(18px,2vw,22px)] leading-normal text-wha-ink-2`}>
            {blog.excerpt}
          </p>
        )}
        <div className={`${styles.word} ${styles.w4} flex flex-wrap items-center gap-3.5`}>
          <span
            aria-hidden="true"
            className="flex h-12 w-12 items-center justify-center rounded-full bg-wha-navy font-bold text-white">
            {initialsOf(authorName)}
          </span>
          <span className="flex flex-1 flex-col">
            <span className="font-bold">{authorName}</span>
            <span className="text-sm text-wha-muted">
              {published && (
                <>
                  Published <time dateTime={toIsoDate(published)}>{formatBlogDate(published, "long")}</time>
                </>
              )}
              {updated && (
                <>
                  {" · "}Updated <time dateTime={toIsoDate(updated)}>{formatBlogDate(updated, "long")}</time>
                </>
              )}
            </span>
          </span>
          <CopyLinkButton
            url={url}
            title={blog.title}
            className={`${styles.lift} h-11 rounded-full border-[1.5px] border-wha-line bg-white px-[18px] text-sm font-bold text-wha-navy`}
          />
        </div>
      </header>

      <div className={`${WRAP} pt-11`}>
        <div className={`${styles.unfold} relative h-[clamp(260px,46vw,680px)] overflow-hidden rounded-[28px] bg-wha-ice sm:rounded-[36px]`}>
          <Image
            src={cover.src}
            unoptimized={cover.unoptimized}
            alt={blog.title}
            fill
            priority
            sizes="(max-width: 1480px) 100vw, 1400px"
            className="object-cover"
          />
        </div>
      </div>

      <div className={`${WRAP} flex max-w-[1180px] flex-col items-start gap-10 pt-14 lg:flex-row lg:gap-16 lg:pt-[72px]`}>
        {toc.length > 1 && (
          <aside aria-labelledby="toc-title" className="w-full flex-shrink-0 lg:sticky lg:top-[110px] lg:w-[220px]">
            <details open className="group rounded-3xl bg-white p-5 shadow-[0_0_0_1px_#E8EDF5] lg:rounded-none lg:bg-transparent lg:p-0 lg:shadow-none">
              <summary
                id="toc-title"
                className={`${EYEBROW} cursor-pointer list-none text-[11px] text-wha-muted marker:hidden lg:pointer-events-none [&::-webkit-details-marker]:hidden`}>
                In this story
              </summary>
              <nav aria-label="In this story" className="mt-3.5 flex flex-col gap-1 border-l-2 border-wha-line">
                {toc.map((t) => (
                  <a
                    key={t.id}
                    href={`#${t.id}`}
                    className={`${styles.toc} -ml-0.5 border-l-2 border-transparent py-2 pl-4 text-sm font-semibold leading-[1.4] text-wha-ink-2`}>
                    {t.text}
                  </a>
                ))}
              </nav>
            </details>
          </aside>
        )}

        <div className="flex min-w-0 max-w-[740px] flex-1 flex-col gap-[30px]">
          <div className={`${styles.prose} wha-story-body`} dangerouslySetInnerHTML={{ __html: html }} />

          <aside
            aria-label="Find it on WHA"
            className="flex flex-col gap-4 rounded-[30px] bg-wha-ice-2 p-[26px]">
            <span className={`${EYEBROW} flex items-center gap-2 text-[11px] text-wha-blue-dark`}>
              <span className="flex text-wha-blue">
                <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M12 2l1.8 5.6L19.5 9.5l-5.7 1.9L12 17l-1.8-5.6L4.5 9.5l5.7-1.9z" />
                </svg>
              </span>
              Book it on WHA
            </span>
            <div className="flex flex-col gap-2.5">
              {[
                { href: "/events", title: "What's on", sub: "Upcoming events and tickets near you" },
                { href: "/search", title: "Book local", sub: "Find and book businesses and services" },
                { href: "/deals", title: "Deals", sub: "Current offers from local businesses" },
              ].map((c) => (
                <Link
                  key={c.href}
                  href={c.href}
                  className={`${styles.lift} group flex items-center gap-4 rounded-[20px] bg-white py-3.5 pl-5 pr-3.5 text-left text-wha-navy hover:text-wha-navy`}>
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="font-display text-[19px] font-bold">{c.title}</span>
                    <span className="text-[13px] text-wha-muted">{c.sub}</span>
                  </span>
                  <span
                    aria-hidden="true"
                    className="flex h-11 w-11 items-center justify-center rounded-full border-[1.5px] border-wha-line transition-all duration-300 group-hover:-rotate-45 group-hover:border-wha-navy group-hover:bg-wha-navy group-hover:text-white">
                    <ArrowIcon />
                  </span>
                </Link>
              ))}
            </div>
          </aside>

          {blog.tags?.length > 0 && (
            <ul aria-label="Tags" className="m-0 flex list-none flex-wrap gap-2 p-0">
              {blog.tags.map((tag) => (
                <li key={tag} className="rounded-full bg-white px-3.5 py-1.5 text-xs font-semibold text-wha-ink-2 shadow-[0_0_0_1px_#E3E9F2]">
                  #{tag}
                </li>
              ))}
            </ul>
          )}

          <div className="mt-2.5 flex items-center gap-[18px] border-t border-[#DCE3EE] pt-7">
            <span
              aria-hidden="true"
              className="flex h-16 w-16 flex-shrink-0 items-center justify-center rounded-full bg-wha-navy text-xl font-bold text-white">
              {initialsOf(authorName)}
            </span>
            <span className="flex flex-col gap-1">
              <span className="font-display text-xl font-extrabold">{authorName}</span>
              <span className="text-[15px] text-wha-ink-2">Writes for What&apos;s Happening Australia.</span>
            </span>
          </div>
        </div>
      </div>

      {moreRelated.length > 0 && (
        <section aria-labelledby="keep-reading" className={`${WRAP} flex flex-col gap-[30px] pt-[110px]`}>
          <div className="flex items-end gap-6">
            <div className="flex flex-1 flex-col gap-3">
              <span className={`${EYEBROW} text-wha-blue-dark`}>Keep reading</span>
              <h2
                id="keep-reading"
                className="m-0 font-display text-[clamp(34px,4vw,56px)] font-extrabold leading-none tracking-[-0.03em]">
                More stories like this.
              </h2>
            </div>
            <Link href="/blog" className={`${styles.lift} flex items-center gap-2 text-[15px] font-bold text-wha-blue-dark`}>
              See all <ArrowIcon />
            </Link>
          </div>
          <div className="grid gap-[26px] [grid-template-columns:repeat(auto-fill,minmax(min(380px,100%),1fr))]">
            {moreRelated.map((r) => (
              <BlogCard key={r._id} blog={r} />
            ))}
          </div>
        </section>
      )}

      {nextPost && (
        <section aria-label="Next story" className={`${WRAP} pt-[110px]`}>
          <Link
            href={`/blog/${nextPost.slug}`}
            className={`${styles.nextp} relative block h-[360px] w-full overflow-hidden rounded-[40px] bg-wha-navy text-left text-white hover:text-white sm:h-[420px]`}>
            <span className="absolute inset-0 opacity-55">
              {(() => {
                const img = blogImage(nextPost.coverImage);
                return (
                  <Image src={img.src} unoptimized={img.unoptimized} alt="" fill sizes="100vw" className={`${styles.zoom} object-cover`} />
                );
              })()}
            </span>
            <span
              aria-hidden="true"
              className="absolute inset-0"
              style={{ background: "linear-gradient(90deg, rgba(5,30,58,0.95) 0%, rgba(5,30,58,0.4) 100%)" }}
            />
            <span className="absolute bottom-[54px] left-[clamp(28px,5vw,64px)] right-[clamp(28px,5vw,64px)] flex flex-col gap-4">
              <span className={`${EYEBROW} text-[#9DB6E3]`}>
                Next story{nextPost.category ? ` · ${nextPost.category}` : ""}
              </span>
              <span className="max-w-[1000px] font-display text-[clamp(32px,5vw,72px)] font-extrabold leading-[0.98] tracking-[-0.04em]">
                {nextPost.title}
              </span>
              <span className="flex items-center gap-2.5 font-bold">
                Keep reading
                <span className={styles.go2}>
                  <ArrowIcon />
                </span>
              </span>
            </span>
          </Link>
        </section>
      )}
      <div className="h-24" />
    </article>
  );
}
