import Image from "next/image";
import Link from "next/link";
import type { BlogType } from "@/services/blog.service";
import BlogCard, { ArrowIcon, metaLine } from "./BlogCard";
import { blogImage, formatBlogDate, initialsOf, toIsoDate } from "./content";
import styles from "./blog.module.css";

type Pagination = { current_page: number; last_page: number; total_number: number };

const WRAP = "mx-auto w-full max-w-[1480px] px-[clamp(20px,4vw,64px)]";
const LABEL = "font-label text-[11px] font-semibold uppercase tracking-[1.4px]";

function blogHref({ category, page }: { category?: string; page?: number }) {
  const params = new URLSearchParams();
  if (category) params.set("category", category);
  if (page && page > 1) params.set("page", String(page));
  const qs = params.toString();
  return `/blog${qs ? `?${qs}` : ""}`;
}

function Cover({ src, sizes, priority }: { src?: string; sizes: string; priority?: boolean }) {
  const img = blogImage(src);
  return (
    <Image
      src={img.src}
      unoptimized={img.unoptimized}
      alt=""
      fill
      priority={priority}
      sizes={sizes}
      className={`${styles.zoom} object-cover`}
    />
  );
}

// ── Bento tiles (design: page === 'blog') ─────────────────────────────

function FeaturedTile({ post, minutes }: { post: BlogType; minutes?: number }) {
  const date = post.publishedAt || post.created_at;
  return (
    <article className={styles.tile} style={{ gridColumn: "span 7", gridRow: "span 4" }}>
      <Link href={`/blog/${post.slug}`} className="absolute inset-0 bg-wha-navy text-left text-white hover:text-white">
        <span className="absolute inset-0">
          <Cover src={post.coverImage} priority sizes="(max-width: 1100px) 100vw, 60vw" />
        </span>
        <span
          aria-hidden="true"
          className="absolute inset-0"
          style={{ background: "linear-gradient(180deg, rgba(5,30,58,0.05) 30%, rgba(5,30,58,0.92) 100%)" }}
        />
        <span className="absolute bottom-[34px] left-6 right-6 flex flex-col gap-3.5 sm:left-9 sm:right-9">
          <span className="flex gap-2">
            <span className={`${LABEL} flex h-[30px] items-center rounded-full bg-white px-3 tracking-[1.2px] text-wha-navy`}>
              Featured
            </span>
            {post.category && (
              <span className={`${LABEL} flex h-[30px] items-center rounded-full border border-white/30 bg-white/20 px-3 tracking-[1.2px] backdrop-blur-md`}>
                {post.category}
              </span>
            )}
          </span>
          <h3 className="font-display text-[clamp(30px,3.4vw,54px)] font-extrabold leading-none tracking-[-0.035em]">
            {post.title}
          </h3>
          {post.excerpt && (
            <span className="line-clamp-3 max-w-[560px] text-[17px] leading-[1.55] text-[#DCE5F5]">{post.excerpt}</span>
          )}
          <span className="flex items-center gap-2.5 text-sm text-[#C9D6EE]">
            <span
              aria-hidden="true"
              className="flex h-[34px] w-[34px] items-center justify-center rounded-full bg-white text-xs font-bold text-wha-navy">
              {initialsOf(post.author?.name)}
            </span>
            {[post.author?.name || "WHA Team", formatBlogDate(date), minutes ? `${minutes} min read` : ""]
              .filter(Boolean)
              .join(" · ")}
          </span>
        </span>
      </Link>
    </article>
  );
}

function CitiesTile() {
  return (
    <article className={styles.tile} style={{ gridColumn: "span 5", gridRow: "span 2", background: "#EEF3FD" }}>
      <div className="absolute inset-0 flex flex-col gap-2.5 p-[30px]">
        <span className={`${LABEL} text-wha-blue-dark`}>Where we are</span>
        <span className="font-display text-[34px] font-extrabold leading-none tracking-[-0.03em] text-wha-navy">
          Canberra.
          <br />
          Sydney.
          <br />
          Newcastle.
        </span>
        <span className="flex-1" />
        <span className="max-w-[300px] text-sm leading-normal text-wha-ink-2">
          Guides to what&apos;s on, where to go and who to book — and how to find it all on WHA.
        </span>
      </div>
    </article>
  );
}

function SplitTile({ post, minutes, wide }: { post: BlogType; minutes?: number; wide?: boolean }) {
  return (
    <article
      className={styles.tile}
      style={{ gridColumn: wide ? "span 8" : "span 5", gridRow: "span 2" }}>
      <Link href={`/blog/${post.slug}`} className="absolute inset-0 flex bg-white text-left text-wha-navy hover:text-wha-navy">
        <span className="flex flex-1 flex-col gap-3 p-6 sm:p-[30px]">
          <span className={`${LABEL} text-wha-blue-dark`}>{metaLine(post, minutes)}</span>
          <h3 className="line-clamp-3 font-display text-[clamp(22px,2.2vw,30px)] font-extrabold leading-[1.05] tracking-[-0.025em]">
            {post.title}
          </h3>
          {post.excerpt && <span className="line-clamp-2 text-[15px] leading-[1.55] text-wha-ink-2">{post.excerpt}</span>}
          <span className="flex-1" />
          <span className="flex items-center gap-2 text-sm font-bold">
            Read the story
            <span className={styles.go2}>
              <ArrowIcon />
            </span>
          </span>
        </span>
        <span className="relative m-2.5 hidden w-[46%] flex-shrink-0 overflow-hidden rounded-[22px] bg-wha-ice sm:block">
          <Cover src={post.coverImage} sizes="(max-width: 1100px) 50vw, 30vw" />
        </span>
      </Link>
    </article>
  );
}

function ImageTile({ post, minutes }: { post: BlogType; minutes?: number }) {
  return (
    <article className={styles.tile} style={{ gridColumn: "span 4", gridRow: "span 3" }}>
      <Link href={`/blog/${post.slug}`} className="absolute inset-0 flex flex-col bg-white p-2.5 text-left text-wha-navy hover:text-wha-navy">
        <span className="relative min-h-0 flex-1 overflow-hidden rounded-[22px] bg-wha-ice">
          <Cover src={post.coverImage} sizes="(max-width: 1100px) 50vw, 33vw" />
          {post.category && (
            <span className="absolute left-3.5 top-3.5 flex h-7 items-center rounded-full bg-white/95 px-[11px] font-label text-[10px] font-semibold uppercase tracking-[1.2px]">
              {post.category}
            </span>
          )}
        </span>
        <span className="flex flex-col gap-2 px-3 pb-2.5 pt-[18px]">
          <h3 className="line-clamp-2 font-display text-2xl font-extrabold leading-[1.1] tracking-[-0.02em]">{post.title}</h3>
          <span className="text-[13px] text-wha-muted">
            {[post.author?.name || "WHA Team", minutes ? `${minutes} min read` : ""].filter(Boolean).join(" · ")}
          </span>
        </span>
      </Link>
    </article>
  );
}

function TopicsTile({ categories }: { categories: string[] }) {
  return (
    <article className={styles.tile} style={{ gridColumn: "span 4", gridRow: "span 3", background: "#051E3A", color: "#FFFFFF" }}>
      <div className="absolute inset-0 flex flex-col gap-1.5 overflow-hidden p-[30px]">
        <h3 className={`${LABEL} mb-2.5 text-[#9DB6E3]`}>Browse by topic</h3>
        <ol className="m-0 flex list-none flex-col p-0">
          {categories.slice(0, 5).map((c, i) => (
            <li key={c} className="border-t border-white/[0.12]">
              <Link href={blogHref({ category: c })} className={`${styles.mr} flex items-center gap-4 py-3.5 text-left text-white hover:text-white`}>
                <span className={`${styles.outline} w-12 flex-shrink-0 font-display text-[34px] font-extrabold leading-[0.9]`}>
                  {String(i + 1).padStart(2, "0")}
                </span>
                <span className="font-display text-lg font-bold capitalize leading-tight">{c}</span>
              </Link>
            </li>
          ))}
        </ol>
      </div>
    </article>
  );
}

function WhatsOnTile() {
  return (
    <article className={styles.tile} style={{ gridColumn: "span 4", gridRow: "span 2", background: "#3771DB", color: "#FFFFFF" }}>
      <Link href="/events" className="absolute inset-0 flex flex-col gap-3 p-7 text-left text-white hover:text-white">
        <span className={`${LABEL} text-[#DCE5F5]`}>This weekend</span>
        <span className="font-display text-[28px] font-extrabold leading-[1.05] tracking-[-0.02em]">
          See what&apos;s on near you, then book it.
        </span>
        <span className="flex-1" />
        <span className="flex items-center gap-2 text-sm font-bold">
          Browse events
          <span className={styles.go2}>
            <ArrowIcon />
          </span>
        </span>
      </Link>
    </article>
  );
}

function OverlayTile({ post }: { post: BlogType }) {
  return (
    <article className={styles.tile} style={{ gridColumn: "span 3", gridRow: "span 2" }}>
      <Link href={`/blog/${post.slug}`} className="absolute inset-0 bg-wha-navy text-left text-white hover:text-white">
        <span className="absolute inset-0">
          <Cover src={post.coverImage} sizes="(max-width: 1100px) 50vw, 25vw" />
        </span>
        <span
          aria-hidden="true"
          className="absolute inset-0"
          style={{ background: "linear-gradient(180deg, rgba(5,30,58,0.1), rgba(5,30,58,0.88))" }}
        />
        <span className="absolute bottom-5 left-[22px] right-[22px] flex flex-col gap-2">
          {post.category && <span className={`${LABEL} text-[10px] tracking-[1.2px] text-[#9DB6E3]`}>{post.category}</span>}
          <h3 className="line-clamp-3 font-display text-[22px] font-extrabold leading-[1.1] tracking-[-0.015em]">{post.title}</h3>
        </span>
      </Link>
    </article>
  );
}

// Spans whatever the overlay tiles leave of the last row (12, 9 or 6).
function SearchTile({ span = 6 }: { span?: number }) {
  return (
    <article className={styles.tile} style={{ gridColumn: `span ${span}`, gridRow: "span 2" }}>
      <Link href="/search" className="absolute inset-0 flex flex-col gap-3 bg-white p-[30px] text-left text-wha-navy hover:text-wha-navy">
        <span className={`${LABEL} flex items-center gap-2 text-wha-blue-dark`}>
          <span className="flex text-wha-blue">
            <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
              <path d="M12 2l1.8 5.6L19.5 9.5l-5.7 1.9L12 17l-1.8-5.6L4.5 9.5l5.7-1.9z" />
            </svg>
          </span>
          Find it on WHA
        </span>
        <span className="max-w-[520px] font-display text-[clamp(26px,2.6vw,34px)] font-extrabold leading-[1.02] tracking-[-0.03em]">
          Read something you like? Find the event, the deal or the person to book.
        </span>
        <span className="flex-1" />
        <span className="flex h-14 items-center gap-2.5 rounded-full bg-wha-page pl-[22px] pr-2 text-[15px] text-wha-muted">
          Search events, businesses and services
          <span className="flex-1" />
          <span className="flex h-[42px] w-[42px] items-center justify-center rounded-full bg-wha-navy text-white">
            <ArrowIcon />
          </span>
        </span>
      </Link>
    </article>
  );
}

// ── Page ───────────────────────────────────────────────────────────────

export default function BlogListingPage({
  blogs,
  pagination,
  categories,
  category,
  page,
  minutes,
}: {
  blogs: BlogType[];
  pagination?: Pagination;
  categories: string[];
  category: string;
  page: number;
  minutes: Record<string, number>;
}) {
  const showBento = page === 1 && !category && blogs.length > 0;
  const [featured, ...rest] = blogs;
  // Posts fill the bento's story slots in order; whatever doesn't fit
  // goes in the "Fresh off the press" list below it.
  const slots = showBento ? rest.slice(0, 6) : [];
  const overflow = showBento ? rest.slice(6) : [];
  const m = (b?: BlogType) => (b ? minutes[b._id] : undefined);
  const heroCovers = blogs.slice(0, 3);
  const lastPage = pagination?.last_page ?? 1;

  return (
    <div className="bg-wha-page text-wha-navy">
      {/* Hero */}
      <section aria-label="WHA Stories" className="relative overflow-hidden bg-wha-navy pb-[90px] pt-[140px] text-white sm:pb-[110px] sm:pt-[150px]">
        <span aria-hidden="true" className={styles.orb} />
        <span aria-hidden="true" className={styles.floor} />
        <div className={`${WRAP} relative flex items-center gap-10`}>
          <div className="flex min-w-0 flex-1 flex-col gap-[26px]">
            <span className={`${styles.word} font-label text-xs font-semibold uppercase tracking-[2px] text-[#9DB6E3]`}>
              WHA Stories · Guides for Australia
            </span>
            <h1 className="m-0 font-display text-[46px] font-extrabold leading-[0.95] tracking-[-0.05em] sm:text-[64px] lg:text-[112px] lg:leading-[0.88] xl:text-[132px]">
              <span className={styles.word}>Stories</span>
              <br />
              <span className={`${styles.word} ${styles.w2} ${styles.outline}`}>from</span>{" "}
              <span className={`${styles.word} ${styles.w3}`}>around</span>
              <br />
              <span className={`${styles.word} ${styles.w4} text-wha-blue-soft`}>the corner.</span>
            </h1>
            <p className={`${styles.word} ${styles.w5} m-0 max-w-[500px] text-[19px] leading-[1.6] text-[#C9D6EE]`}>
              Local guides, things to do and the best of what&apos;s on across Australia — plus practical advice for
              local businesses.
            </p>
            <div className={`${styles.word} ${styles.w5} flex flex-wrap gap-3`}>
              {featured && (
                <Link
                  href={`/blog/${featured.slug}`}
                  className={`${styles.lift} inline-flex h-14 items-center gap-2.5 rounded-full bg-white px-[26px] text-[15px] font-bold text-wha-navy hover:text-wha-navy`}>
                  Read the cover story <ArrowIcon />
                </Link>
              )}
              <a
                href="#all-stories"
                className={`${styles.lift} inline-flex h-14 items-center rounded-full border-[1.5px] border-white/40 px-[26px] text-[15px] font-bold text-white hover:text-white`}>
                Browse all
              </a>
            </div>
          </div>
          {heroCovers.length > 0 && (
            <div aria-hidden="true" className="hidden min-w-0 flex-1 lg:block">
              <div className={styles.stack}>
                {heroCovers.map((b) => {
                  const img = blogImage(b.coverImage);
                  return (
                    <span key={b._id} className={styles.stackCard}>
                      <Image src={img.src} unoptimized={img.unoptimized} alt="" fill sizes="360px" className="object-cover" />
                    </span>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Topic marquee (decorative) */}
      {categories.length > 0 && (
        <section aria-hidden="true" className="overflow-hidden bg-wha-navy pb-[22px]">
          <div className={styles.mask}>
            <div className={styles.marq}>
              {[0, 1, 2, 3].map((copy) =>
                categories.map((c) => (
                  <span
                    key={`${copy}-${c}`}
                    className={`${styles.outline} whitespace-nowrap px-[30px] font-display text-[40px] font-extrabold capitalize`}>
                    {c}
                  </span>
                )),
              )}
            </div>
          </div>
        </section>
      )}

      <div id="all-stories" className={`${WRAP} flex scroll-mt-24 flex-col gap-[34px] pt-16`}>
        {/* Topic filter — real links, so every topic page is crawlable */}
        {categories.length > 0 && (
          <nav aria-label="Topics" className="flex flex-wrap gap-2">
            {["", ...categories].map((c) => {
              const active = c === category;
              return (
                <Link
                  key={c || "all"}
                  href={blogHref({ category: c })}
                  aria-current={active ? "page" : undefined}
                  className={`${styles.lift} inline-flex h-11 items-center rounded-full px-[18px] text-sm font-bold capitalize ${
                    active
                      ? "bg-wha-navy text-white hover:text-white"
                      : "border-[1.5px] border-wha-line bg-white text-wha-navy hover:text-wha-navy"
                  }`}>
                  {c || "All"}
                </Link>
              );
            })}
          </nav>
        )}

        {blogs.length === 0 ? (
          <div className="flex flex-col items-center rounded-[32px] bg-white px-6 py-24 text-center shadow-[0_0_0_1px_#E8EDF5]">
            <p className="font-display text-3xl font-extrabold">No stories yet</p>
            <p className="mt-2 text-wha-ink-2">Check back soon — or see <Link href="/events">what&apos;s on</Link> in the meantime.</p>
          </div>
        ) : showBento ? (
          <div>
          <h2 className="sr-only">All stories</h2>
          <div className={styles.bento}>
            <FeaturedTile post={featured} minutes={m(featured)} />
            <CitiesTile />
            {slots[0] && <SplitTile post={slots[0]} minutes={m(slots[0])} />}
            {slots[1] && <ImageTile post={slots[1]} minutes={m(slots[1])} />}
            {slots[2] && <ImageTile post={slots[2]} minutes={m(slots[2])} />}
            {categories.length > 1 && <TopicsTile categories={categories} />}
            {slots[3] && <SplitTile post={slots[3]} minutes={m(slots[3])} wide />}
            <WhatsOnTile />
            {slots[4] && <OverlayTile post={slots[4]} />}
            {slots[5] && <OverlayTile post={slots[5]} />}
            <SearchTile span={12 - 3 * [slots[4], slots[5]].filter(Boolean).length} />
          </div>
          </div>
        ) : (
          <div className="flex flex-col gap-6">
            <h2 className="m-0 font-display text-[clamp(34px,4vw,56px)] font-extrabold capitalize leading-none tracking-[-0.03em]">
              {category || "All stories"}{" "}
              <span className="text-[0.5em] tracking-[-0.01em] text-[#8492A6]">{pagination?.total_number ?? blogs.length}</span>
            </h2>
            <div className="grid gap-[26px] [grid-template-columns:repeat(auto-fill,minmax(min(380px,100%),1fr))]">
              {blogs.map((b) => (
                <BlogCard key={b._id} blog={b} minutes={m(b)} />
              ))}
            </div>
          </div>
        )}

        {/* Pagination — plain links so crawlers can reach every page */}
        {lastPage > 1 && (
          <nav aria-label="Pagination" className="flex flex-wrap items-center justify-center gap-2 pt-6">
            {page > 1 && (
              <Link
                href={blogHref({ category, page: page - 1 })}
                rel="prev"
                className="inline-flex h-11 items-center rounded-full border-[1.5px] border-wha-line bg-white px-[18px] text-sm font-bold text-wha-navy">
                ‹ Newer
              </Link>
            )}
            {Array.from({ length: lastPage }, (_, i) => i + 1).map((p) => (
              <Link
                key={p}
                href={blogHref({ category, page: p })}
                aria-current={p === page ? "page" : undefined}
                className={`inline-flex h-11 w-11 items-center justify-center rounded-full text-sm font-bold ${
                  p === page ? "bg-wha-navy text-white hover:text-white" : "border-[1.5px] border-wha-line bg-white text-wha-navy"
                }`}>
                {p}
              </Link>
            ))}
            {page < lastPage && (
              <Link
                href={blogHref({ category, page: page + 1 })}
                rel="next"
                className="inline-flex h-11 items-center rounded-full border-[1.5px] border-wha-line bg-white px-[18px] text-sm font-bold text-wha-navy">
                Older ›
              </Link>
            )}
          </nav>
        )}
      </div>

      {overflow.length > 0 && (
        <section aria-labelledby="latest-title" className={`${WRAP} flex flex-col gap-2.5 pt-[110px]`}>
          <div className="flex flex-col gap-3">
            <span className="font-label text-xs font-semibold uppercase tracking-[2px] text-wha-blue-dark">Latest</span>
            <h2
              id="latest-title"
              className="m-0 font-display text-[clamp(34px,4vw,56px)] font-extrabold leading-none tracking-[-0.03em]">
              Fresh off the press.
            </h2>
          </div>
          <ul className="mt-6 flex list-none flex-col p-0">
            {overflow.map((b) => {
              const date = b.publishedAt || b.created_at;
              const img = blogImage(b.coverImage);
              return (
                <li key={b._id}>
                  <Link
                    href={`/blog/${b.slug}`}
                    className={`${styles.lrow} flex items-center gap-7 border-t border-[#DCE3EE] px-2 py-[26px] text-left text-wha-navy hover:text-wha-navy`}>
                    <time
                      dateTime={toIsoDate(date)}
                      className="hidden w-[150px] flex-shrink-0 font-label text-xs font-semibold uppercase tracking-[1px] text-wha-muted md:block">
                      {formatBlogDate(date)}
                    </time>
                    <span className="flex-1 font-display text-[clamp(22px,2.4vw,34px)] font-bold leading-[1.1] tracking-[-0.02em]">
                      {b.title}
                    </span>
                    <span className="hidden w-[140px] text-sm capitalize text-wha-ink-2 md:block">{b.category}</span>
                    <span className={`${styles.lthumb} relative h-[84px] w-[120px] flex-shrink-0 overflow-hidden rounded-2xl bg-wha-ice`}>
                      <Image src={img.src} unoptimized={img.unoptimized} alt="" fill sizes="120px" className="object-cover" />
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      <div className="h-24" />
    </div>
  );
}
