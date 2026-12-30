// The sections a business website is built from. Each draws itself from its
// saved settings (props) and the business's live WHA data. A section with
// nothing to show (no photos, no reviews…) is left out of the public site;
// in the editor's preview it says what's missing instead.
import Image from "next/image";
import EmbedBooking from "@/components/Embed/EmbedBooking";
import EmbedShell from "@/components/Embed/EmbedShell";
import { SITE_URL } from "@/lib/seo";
import { fill } from "@/lib/site/doc";
import { HeroCarousel, HeroVideo, SnapRow } from "./HeroMedia";
import { DAY_ORDER, durationLabel, instagramUrl, mapsUrl, priceLabel, telHref, timeLabel, usableImages } from "./format";
import { BookLink, Empty, Eyebrow, Heading, Paragraphs, Stars, list, str, t, type Ctx, type Props } from "./parts";
import { plain, rich } from "./rich";
import {
  AboutOverlap,
  ContactCards,
  CtaPremium,
  FaqSplit,
  GalleryBento,
  HeroPremium,
  HoursSplit,
  ReviewsFeatured,
  ServicesIndex,
  TeamPortraits,
} from "./SitePremium";

export type { Ctx };

// ---------------------------------------------------------------- hero

const HERO_HEIGHT: Record<string, string> = { medium: "min-h-[60svh]", tall: "min-h-[80svh]", screen: "min-h-[100svh]" };

export function Hero({ s, ctx, id }: Props) {
  const { business } = ctx.data;
  const images = usableImages(list(s.props.images).length ? list(s.props.images) : business.photos);
  const headline = t(s.props.headline, ctx) || business.name;
  const sub = t(s.props.subheadline, ctx);
  const primary = str(s.props.primaryLabel) || "Book now";
  const secondary = str(s.props.secondary);
  const tel = telHref(business.phone);
  const height = HERO_HEIGHT[str(s.props.height)] ?? HERO_HEIGHT.tall;
  const centered = s.style.align === "center";
  const overlay = Math.min(80, Math.max(0, Number(s.props.overlay) || 0)) / 100;
  const rating = s.props.showRating && business.rating && business.reviewCount ? business.rating : null;
  const eyebrow = plain(t(s.props.eyebrow, ctx));
  if (s.variant === "editorial" || s.variant === "collage" || s.variant === "framed") return <HeroPremium s={s} ctx={ctx} id={id} />;

  const secondaryLink =
    secondary === "call" && tel ? { href: tel, label: "Call us" }
    : secondary === "services" && ctx.anchorFor("services") ? { href: `#${ctx.anchorFor("services")}`, label: "See services" }
    : secondary === "contact" && ctx.anchorFor("contact") ? { href: `#${ctx.anchorFor("contact")}`, label: "Find us" }
    : null;

  const copy = (onMedia: boolean) => (
    <div className={`flex max-w-[44rem] flex-col gap-5 ${centered ? "mx-auto items-center text-center" : ""}`}>
      {rating ? (
        <p className={`text-sm font-semibold ${onMedia ? "text-white/90" : "w-muted"}`}>
          <Stars rating={rating} /> {rating.toFixed(1)} · {business.reviewCount} review{business.reviewCount === 1 ? "" : "s"}
        </p>
      ) : null}
      {eyebrow ? <p className={`w-pill ${onMedia ? "border-white/50 text-white" : ""}`}>{eyebrow}</p> : null}
      <h1 className="w-h1">{rich(headline)}</h1>
      {sub ? <p className={onMedia ? "text-[1.15em] text-white/90" : "w-lead"}>{rich(sub)}</p> : null}
      <div className={`mt-2 flex flex-wrap gap-3 ${centered ? "justify-center" : ""}`}>
        <BookLink ctx={ctx} label={primary} />
        {secondaryLink ? (
          <a
            href={secondaryLink.href}
            className="w-btn w-btn-ghost"
            style={onMedia ? { color: "#fff", borderColor: "rgba(255,255,255,0.6)" } : undefined}>
            {secondaryLink.label}
          </a>
        ) : null}
      </div>
    </div>
  );

  if (s.variant === "split") {
    return (
      <section id={id} className="w-sec">
        <div className="w-wrap w-two grid items-center gap-10 md:grid-cols-2 md:gap-14">
          {copy(false)}
          <div className="w-img aspect-[4/3] md:aspect-[4/5]">
            {images[0] ? (
              <Image src={images[0]} alt={business.name} fill priority sizes="(min-width: 768px) 50vw, 100vw" className="object-cover" />
            ) : (
              <div className="grid size-full place-items-center font-[family-name:var(--s-heading-font)] text-[5rem] text-[var(--c-muted)]">
                {business.name.slice(0, 1)}
              </div>
            )}
          </div>
        </div>
      </section>
    );
  }

  if (s.variant === "centered" || images.length === 0) {
    return (
      <section id={id} className={`w-sec flex items-center ${s.variant === "centered" ? height : ""}`}>
        <div className="w-wrap">{copy(false)}</div>
      </section>
    );
  }

  const video = s.variant === "video" ? str(s.props.video) : "";
  return (
    <section id={id} className={`relative isolate flex items-center overflow-hidden ${height}`} style={{ background: "#0b0f14" }}>
      {s.variant === "carousel" && images.length > 1 ? (
        <HeroCarousel images={images} alt={business.name} />
      ) : video ? (
        <HeroVideo src={video} poster={images[0] ?? null} />
      ) : (
        <Image src={images[0]} alt={business.name} fill priority sizes="100vw" className="object-cover" />
      )}
      <div className="absolute inset-0 z-[1]" style={{ background: `rgba(0,0,0,${overlay})` }} aria-hidden="true" />
      <div className="w-wrap w-on-media relative z-10 py-[var(--w-pad)] text-white">{copy(true)}</div>
    </section>
  );
}

// ---------------------------------------------------------------- booking

export function Booking({ s, ctx, id }: Props) {
  const { booking, business } = ctx.data;
  const title = t(s.props.title, ctx) || "Book online";
  const intro = t(s.props.intro, ctx);
  let body: React.ReactNode;
  if (booking) {
    body = (
      <div className="w-card overflow-hidden p-0">
        <EmbedShell
          slug={booking.slug}
          theme={ctx.theme.mode}
          primary={ctx.theme.colors.accent}
          popup={false}
          allowedDomains={[]}
          siteUrl={SITE_URL}>
          <EmbedBooking data={booking} serviceId={null} />
        </EmbedShell>
      </div>
    );
  } else if (business.bookingLink) {
    body = (
      <a href={business.bookingLink} target="_blank" rel="noopener noreferrer" className="w-btn">
        Book on our booking page
      </a>
    );
  } else {
    const tel = telHref(business.phone);
    body = (
      <p className="w-muted">
        Online booking isn&apos;t available right now.
        {tel ? (
          <>
            {" "}
            Call us on <a href={tel}>{business.phone}</a>.
          </>
        ) : null}
      </p>
    );
  }

  if (s.variant === "split") {
    return (
      <section id={id} className="w-sec">
        <div className="w-wrap w-two grid items-start gap-10 md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          <div className="flex flex-col gap-4 md:sticky md:top-28">
            <Eyebrow s={s} ctx={ctx} />
            <h2 className="w-h2">{rich(title)}</h2>
            {intro ? <p className="w-lead">{rich(intro)}</p> : null}
          </div>
          <div className="min-w-0">{body}</div>
        </div>
      </section>
    );
  }
  return (
    <section id={id} className="w-sec">
      <div className="w-wrap">
        <div className={`mx-auto flex max-w-[640px] flex-col gap-6 ${s.style.align === "center" ? "text-center" : ""}`}>
          <div className={`flex flex-col gap-3 ${s.style.align === "center" ? "items-center" : ""}`}>
            <Eyebrow s={s} ctx={ctx} />
            <h2 className="w-h2">{rich(title)}</h2>
            {intro ? <p className="w-lead">{rich(intro)}</p> : null}
          </div>
          <div className="text-left">{body}</div>
        </div>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- services

export function Services({ s, ctx, id }: Props) {
  const services = ctx.data.booking?.services ?? [];
  const showPrices = s.props.showPrices !== false;
  const showDuration = s.props.showDuration !== false;
  const showBook = s.props.showBook !== false && !!ctx.data.booking;
  if (!services.length) {
    if (!ctx.preview) return null;
    return (
      <section id={id} className="w-sec">
        <div className="w-wrap">
          <Heading s={s} ctx={ctx} />
          <Empty ctx={ctx}>Add services to your WHA catalog and they appear here with their prices.</Empty>
        </div>
      </section>
    );
  }
  const meta = (svc: (typeof services)[number]) =>
    [showPrices ? priceLabel(svc) : null, showDuration ? durationLabel(svc) : null].filter(Boolean).join(" · ");
  if (s.variant === "index") return <ServicesIndex s={s} ctx={ctx} id={id} />;

  let body: React.ReactNode;
  if (s.variant === "menu") {
    const groups = new Map<string, typeof services>();
    for (const svc of services) {
      const key = svc.category?.trim() || "";
      groups.set(key, [...(groups.get(key) ?? []), svc]);
    }
    body = (
      <div className="mx-auto flex max-w-[760px] flex-col gap-10">
        {[...groups.entries()].map(([group, items]) => (
          <div key={group || "all"} className="flex flex-col gap-5">
            {group ? <h3 className="w-h3 text-center">{group}</h3> : null}
            {items.map((svc) => (
              <div key={svc.id}>
                <div className="flex items-baseline gap-3">
                  <span className="font-semibold">{svc.name}</span>
                  <span className="flex-1 translate-y-[-0.3em] border-b border-dotted border-[var(--c-line)]" aria-hidden="true" />
                  {showPrices ? <span className="font-semibold">{priceLabel(svc)}</span> : null}
                </div>
                {svc.description ? <p className="w-muted mt-1 text-[0.92em]">{svc.description}</p> : null}
              </div>
            ))}
          </div>
        ))}
      </div>
    );
  } else if (s.variant === "pricelist") {
    body = (
      <ul className="w-grid m-0 grid list-none gap-x-14 p-0 md:grid-cols-2">
        {services.map((svc) => (
          <li key={svc.id} className="border-b border-[var(--c-line)] py-4">
            <div className="flex items-baseline gap-3">
              <span className="font-semibold">{svc.name}</span>
              <span className="flex-1 translate-y-[-0.3em] border-b border-dotted border-[var(--c-line)]" aria-hidden="true" />
              {showPrices ? <span className="font-semibold tabular-nums">{priceLabel(svc)}</span> : null}
            </div>
            {showDuration && durationLabel(svc) ? <p className="w-muted mt-0.5 text-[0.9em]">{durationLabel(svc)}</p> : null}
          </li>
        ))}
      </ul>
    );
  } else if (s.variant === "list") {
    body = (
      <ul className="m-0 list-none divide-y divide-[var(--c-line)] border-y border-[var(--c-line)] p-0">
        {services.map((svc) => (
          <li key={svc.id} className="flex flex-wrap items-center gap-x-6 gap-y-3 py-5">
            <div className="min-w-0 basis-full sm:basis-0 sm:flex-1">
              <div className="w-h3 text-[1.1em]">{svc.name}</div>
              {svc.description ? <p className="w-muted mt-1 line-clamp-2 text-[0.95em]">{svc.description}</p> : null}
            </div>
            {meta(svc) ? <div className="font-semibold">{meta(svc)}</div> : null}
            {showBook ? <BookLink ctx={ctx} label="Book" ghost /> : null}
          </li>
        ))}
      </ul>
    );
  } else {
    body = (
      <div className="w-grid grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {services.map((svc) => (
          <article key={svc.id} className="w-card flex flex-col gap-3 p-6">
            <h3 className="w-h3">{svc.name}</h3>
            {svc.description ? <p className="w-muted line-clamp-3 text-[0.95em]">{svc.description}</p> : null}
            <div className="mt-auto flex flex-wrap items-center justify-between gap-3 pt-2">
              {meta(svc) ? <span className="font-semibold">{meta(svc)}</span> : <span />}
              {showBook ? <BookLink ctx={ctx} label="Book" ghost /> : null}
            </div>
          </article>
        ))}
      </div>
    );
  }
  return (
    <section id={id} className="w-sec">
      <div className="w-wrap">
        <Heading s={s} ctx={ctx} />
        {body}
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- about

export function About({ s, ctx, id }: Props) {
  const { business } = ctx.data;
  const body = t(s.props.body, ctx) || business.about;
  const image = usableImages(list(s.props.image))[0] ?? usableImages(business.photos)[1] ?? usableImages(business.photos)[0];
  if (!body) {
    if (!ctx.preview) return null;
    return (
      <section id={id} className="w-sec">
        <div className="w-wrap">
          <Heading s={s} ctx={ctx} />
          <Empty ctx={ctx}>Write a few words here, or add an About text to your business profile.</Empty>
        </div>
      </section>
    );
  }
  if (s.variant === "overlap" && image) return <AboutOverlap s={s} ctx={ctx} id={id} />;
  const text = (
    <div className={`flex max-w-[62ch] flex-col gap-5 ${s.style.align === "center" && (s.variant === "text" || !image) ? "items-center" : ""}`}>
      <Eyebrow s={s} ctx={ctx} />
      <h2 className="w-h2">{rich(t(s.props.title, ctx) || "About us")}</h2>
      <Paragraphs text={body} className="w-muted" />
      {s.props.showButton === true ? (
        <div className="mt-1">
          <BookLink ctx={ctx} label="Book now" />
        </div>
      ) : null}
    </div>
  );
  if (s.variant === "text" || !image) {
    return (
      <section id={id} className="w-sec">
        <div className={`w-wrap ${s.style.align === "center" ? "flex justify-center text-center" : ""}`}>{text}</div>
      </section>
    );
  }
  if (s.variant === "banner") {
    return (
      <section id={id} className="w-sec">
        <div className="w-wrap flex flex-col gap-10 md:gap-14">
          <div className="w-img aspect-[4/3] md:aspect-[21/9]">
            <Image src={image} alt={business.name} fill sizes="100vw" className="object-cover" />
          </div>
          <div className="grid gap-6 md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] md:gap-16">
            <div className="flex flex-col gap-5">
              <Eyebrow s={s} ctx={ctx} />
              <h2 className="w-h2">{rich(t(s.props.title, ctx) || "About us")}</h2>
            </div>
            <div className="flex flex-col gap-5">
              <Paragraphs text={body} className="w-muted" />
              {s.props.showButton === true ? (
                <div className="mt-1">
                  <BookLink ctx={ctx} label="Book now" />
                </div>
              ) : null}
            </div>
          </div>
        </div>
      </section>
    );
  }
  const left = s.variant === "imageLeft";
  return (
    <section id={id} className="w-sec">
      <div className="w-wrap grid items-center gap-10 md:grid-cols-2 md:gap-16">
        <div className={`w-img aspect-[4/3] ${left ? "" : "md:order-2"}`}>
          <Image src={image} alt={business.name} fill sizes="(min-width: 768px) 50vw, 100vw" className="object-cover" />
        </div>
        {text}
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- gallery

const GALLERY_COLS: Record<string, string> = { "2": "sm:grid-cols-2", "3": "sm:grid-cols-2 lg:grid-cols-3", "4": "sm:grid-cols-2 lg:grid-cols-4" };
const MASONRY_COLS: Record<string, string> = { "2": "sm:columns-2", "3": "sm:columns-2 lg:columns-3", "4": "sm:columns-2 lg:columns-4" };

export function Gallery({ s, ctx, id }: Props) {
  const { business } = ctx.data;
  const images = usableImages(list(s.props.images).length ? list(s.props.images) : business.photos);
  const cols = str(s.props.columns) || "3";
  const alt = (i: number) => `${business.name}, photo ${i + 1} of ${images.length}`;
  let body: React.ReactNode;
  if (!images.length) {
    body = <Empty ctx={ctx}>Add photos here, or to your business profile.</Empty>;
    if (!ctx.preview) return null;
  } else if (s.variant === "bento") {
    body = <GalleryBento images={images} alt={alt} />;
  } else if (s.variant === "carousel") {
    body = (
      <SnapRow label={plain(t(s.props.title, ctx)) || "Gallery"}>
        {images.map((src, i) => (
          <div key={src + i} className="w-img aspect-[4/3] w-[80%] shrink-0 snap-start sm:w-[45%] lg:w-[32%]">
            <Image src={src} alt={alt(i)} fill sizes="(min-width: 1024px) 33vw, 80vw" className="object-cover" />
          </div>
        ))}
      </SnapRow>
    );
  } else if (s.variant === "masonry") {
    body = (
      <div className={`gap-4 [column-fill:_balance] ${MASONRY_COLS[cols] ?? MASONRY_COLS["3"]}`}>
        {images.map((src, i) => (
          <div key={src + i} className={`w-img mb-4 break-inside-avoid ${i % 3 === 0 ? "aspect-[3/4]" : i % 3 === 1 ? "aspect-square" : "aspect-[4/3]"}`}>
            <Image src={src} alt={alt(i)} fill sizes="(min-width: 1024px) 33vw, 50vw" className="object-cover" />
          </div>
        ))}
      </div>
    );
  } else {
    body = (
      <div className={`grid grid-cols-1 gap-4 ${GALLERY_COLS[cols] ?? GALLERY_COLS["3"]}`}>
        {images.map((src, i) => (
          <div key={src + i} className="w-img aspect-square">
            <Image src={src} alt={alt(i)} fill sizes="(min-width: 1024px) 33vw, 50vw" className="object-cover" />
          </div>
        ))}
      </div>
    );
  }
  return (
    <section id={id} className="w-sec">
      <div className="w-wrap">
        <Heading s={s} ctx={ctx} fallback="Gallery" />
        {body}
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- hours

export function Hours({ s, ctx, id }: Props) {
  const hours = ctx.data.hours;
  const note = t(s.props.note, ctx);
  const days = hours ? DAY_ORDER.map((d) => hours.days.find((x) => x.day === d) ?? { day: d, open: false, from: "", to: "" }) : [];
  const line = (d: (typeof days)[number]) => (d.open && d.from && d.to ? `${timeLabel(d.from)} – ${timeLabel(d.to)}` : "Closed");
  let body: React.ReactNode;
  if (s.variant === "split" && hours && (hours.is24_7 || hours.days.some((d) => d.open))) return <HoursSplit s={s} ctx={ctx} id={id} />;
  if (!hours || (!hours.is24_7 && !hours.days.some((d) => d.open))) {
    if (!ctx.preview) return null;
    body = <Empty ctx={ctx}>Set your opening hours in WHA and they appear here.</Empty>;
  } else if (hours.is24_7) {
    body = <p className="w-h3">Open 24 hours, 7 days</p>;
  } else if (s.variant === "compact") {
    body = (
      <dl className="m-0 grid max-w-[520px] grid-cols-[auto_1fr] gap-x-8 gap-y-2">
        {days.map((d) => (
          <div key={d.day} className="contents">
            <dt className="font-semibold">{d.day.slice(0, 3)}</dt>
            <dd className="m-0 w-muted">{line(d)}</dd>
          </div>
        ))}
      </dl>
    );
  } else {
    body = (
      <table className="w-full max-w-[560px] border-collapse">
        <caption className="sr-only">Opening hours</caption>
        <tbody>
          {days.map((d) => (
            <tr key={d.day} className="border-b border-[var(--c-line)]">
              <th scope="row" className="py-3 pr-6 text-left font-semibold">
                {d.day}
              </th>
              <td className={`py-3 text-right ${d.open ? "" : "w-muted"}`}>{line(d)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    );
  }
  return (
    <section id={id} className="w-sec">
      <div className={`w-wrap ${s.style.align === "center" ? "flex flex-col items-center text-center" : ""}`}>
        <Heading s={s} ctx={ctx} fallback="Opening hours" />
        {body}
        {note ? <p className="w-muted mt-5 text-[0.95em]">{note}</p> : null}
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- reviews

export function Reviews({ s, ctx, id }: Props) {
  const min = Number(str(s.props.minRating) || "1");
  const max = Math.max(1, Number(s.props.max) || 6);
  const reviews = ctx.data.reviews.filter((r) => r.rating >= min && r.text.trim()).slice(0, max);
  const { business } = ctx.data;
  const summary =
    business.rating && business.reviewCount ? (
      <p className="w-muted mb-8 font-semibold">
        <Stars rating={business.rating} /> {business.rating.toFixed(1)} from {business.reviewCount} review{business.reviewCount === 1 ? "" : "s"} on{" "}
        <a href={business.whaUrl} target="_blank" rel="noopener noreferrer">
          What&apos;s Happening Australia
        </a>
      </p>
    ) : null;
  const card = (r: (typeof reviews)[number], i: number, extra = "") => (
    <figure key={i} className={`w-card m-0 flex flex-col gap-4 p-6 ${extra}`}>
      <Stars rating={r.rating} />
      <blockquote className="m-0">
        <p className="line-clamp-6">&ldquo;{r.text}&rdquo;</p>
      </blockquote>
      <figcaption className="w-muted mt-auto text-sm font-semibold">{r.name}</figcaption>
    </figure>
  );
  let body: React.ReactNode;
  if (s.variant === "featured" && reviews.length) return <ReviewsFeatured s={s} ctx={ctx} id={id} />;
  if (!reviews.length) {
    if (!ctx.preview) return null;
    body = <Empty ctx={ctx}>Reviews customers leave on WHA appear here.</Empty>;
  } else if (s.variant === "quote") {
    const r = reviews[0];
    body = (
      <figure className="m-0 mx-auto flex max-w-[52rem] flex-col items-center gap-6 text-center">
        <Stars rating={r.rating} />
        <blockquote className="m-0">
          <p className="w-h2 font-[family-name:var(--s-heading-font)] text-[clamp(1.4rem,3vw,2.2rem)] normal-case">&ldquo;{r.text}&rdquo;</p>
        </blockquote>
        <figcaption className="w-muted font-semibold">{r.name}</figcaption>
      </figure>
    );
  } else if (s.variant === "wall") {
    body = <div className="w-cols gap-5 text-left sm:columns-2 lg:columns-3">{reviews.map((r, i) => card(r, i, "mb-5 break-inside-avoid [&_p]:line-clamp-none"))}</div>;
  } else if (s.variant === "carousel") {
    body = <SnapRow label="Customer reviews">{reviews.map((r, i) => card(r, i, "w-[85%] shrink-0 snap-start sm:w-[46%] lg:w-[31%]"))}</SnapRow>;
  } else {
    body = <div className="w-grid grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{reviews.map((r, i) => card(r, i))}</div>;
  }
  return (
    <section id={id} className="w-sec">
      <div className={`w-wrap ${s.style.align === "center" ? "text-center" : ""}`}>
        <Heading s={s} ctx={ctx} fallback="What customers say" />
        {s.variant !== "quote" ? summary : null}
        {body}
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- team

export function Team({ s, ctx, id }: Props) {
  const team = ctx.data.team.filter((m) => m.name);
  let body: React.ReactNode;
  const face = (m: (typeof team)[number], size: string) =>
    m.image ? (
      <div className={`w-img ${size} shrink-0`}>
        <Image src={m.image} alt={m.name} fill sizes="240px" className="object-cover" />
      </div>
    ) : (
      <div className={`w-img ${size} grid shrink-0 place-items-center font-[family-name:var(--s-heading-font)] text-[2rem]`} aria-hidden="true">
        {m.name.slice(0, 1)}
      </div>
    );
  if (s.variant === "portraits" && team.length) return <TeamPortraits s={s} ctx={ctx} id={id} />;
  if (!team.length) {
    if (!ctx.preview) return null;
    body = <Empty ctx={ctx}>Add your team in WHA and they appear here.</Empty>;
  } else if (s.variant === "list") {
    body = (
      <ul className="m-0 grid list-none gap-6 p-0 md:grid-cols-2">
        {team.map((m, i) => (
          <li key={i} className="flex items-start gap-5">
            {face(m, "size-20 rounded-full")}
            <div>
              <h3 className="w-h3">{m.name}</h3>
              {m.title ? <p className="w-muted">{m.title}</p> : null}
              {m.bio ? <p className="w-muted mt-2 text-[0.95em]">{m.bio}</p> : null}
            </div>
          </li>
        ))}
      </ul>
    );
  } else {
    body = (
      <div className="w-grid grid grid-cols-2 gap-6 md:grid-cols-3 lg:grid-cols-4">
        {team.map((m, i) => (
          <article key={i} className="flex flex-col gap-3">
            {face(m, "aspect-[4/5] w-full")}
            <div>
              <h3 className="w-h3 text-[1.1em]">{m.name}</h3>
              {m.title ? <p className="w-muted text-[0.95em]">{m.title}</p> : null}
            </div>
          </article>
        ))}
      </div>
    );
  }
  return (
    <section id={id} className="w-sec">
      <div className="w-wrap">
        <Heading s={s} ctx={ctx} fallback="Meet the team" />
        {body}
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- faq

export function Faq({ s, ctx, id }: Props) {
  const items = (Array.isArray(s.props.items) ? (s.props.items as { q: string; a: string }[]) : []).filter((i) => i.q.trim());
  let body: React.ReactNode;
  if (s.variant === "split" && items.length) return <FaqSplit s={s} ctx={ctx} id={id} />;
  if (!items.length) {
    if (!ctx.preview) return null;
    body = <Empty ctx={ctx}>Add questions and answers in the editor.</Empty>;
  } else if (s.variant === "list") {
    body = (
      <dl className="m-0 grid max-w-[860px] gap-8">
        {items.map((i, n) => (
          <div key={n}>
            <dt className="w-h3 text-[1.1em]">{fill(i.q, ctx.fillCtx)}</dt>
            <dd className="w-muted m-0 mt-2">
              <Paragraphs text={fill(i.a, ctx.fillCtx)} />
            </dd>
          </div>
        ))}
      </dl>
    );
  } else {
    body = (
      <div className="max-w-[860px] divide-y divide-[var(--c-line)] border-y border-[var(--c-line)]">
        {items.map((i, n) => (
          <details key={n} className="group py-5">
            <summary className="flex items-center justify-between gap-6 font-semibold">
              <span>{rich(fill(i.q, ctx.fillCtx))}</span>
              <span aria-hidden="true" className="text-[1.4em] leading-none transition-transform group-open:rotate-45">
                +
              </span>
            </summary>
            <div className="w-muted mt-3">
              <Paragraphs text={fill(i.a, ctx.fillCtx)} />
            </div>
          </details>
        ))}
      </div>
    );
  }
  return (
    <section id={id} className="w-sec">
      <div className={`w-wrap ${s.style.align === "center" ? "flex flex-col items-center" : ""}`}>
        <Heading s={s} ctx={ctx} fallback="Questions" />
        {body}
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- call to action

export function Cta({ s, ctx, id }: Props) {
  const { business } = ctx.data;
  const action = str(s.props.action);
  const label = str(s.props.buttonLabel) || "Book now";
  const href =
    action === "call" ? telHref(business.phone)
    : action === "email" && business.email ? `mailto:${business.email}`
    : action === "link" ? str(s.props.link) || null
    : null;
  const button = action === "book" || !href ? (
    <BookLink ctx={ctx} label={label} />
  ) : (
    <a href={href} className="w-btn" {...(action === "link" ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
      {label}
    </a>
  );
  const body = t(s.props.body, ctx);
  if (s.variant === "image" || s.variant === "card") return <CtaPremium s={s} ctx={ctx} id={id} button={button} />;
  const text = (
    <div className={`flex flex-col gap-5 ${s.style.align === "center" ? "items-center text-center" : ""}`}>
      <Eyebrow s={s} ctx={ctx} />
      <h2 className="w-h2">{rich(t(s.props.title, ctx) || "Ready when you are")}</h2>
      {body ? <p className="w-lead">{rich(body)}</p> : null}
      <div>{button}</div>
    </div>
  );
  const image = usableImages(list(s.props.image))[0] ?? usableImages(business.photos)[0];
  if (s.variant === "split" && image) {
    return (
      <section id={id} className="w-sec">
        <div className="w-wrap w-two grid items-center gap-10 md:grid-cols-2">
          <div className="w-img aspect-[4/3]">
            <Image src={image} alt="" fill sizes="(min-width: 768px) 50vw, 100vw" className="object-cover" />
          </div>
          {text}
        </div>
      </section>
    );
  }
  return (
    <section id={id} className="w-sec">
      <div className="w-wrap">{text}</div>
    </section>
  );
}

// ---------------------------------------------------------------- text

export function TextBlock({ s, ctx, id }: Props) {
  const title = t(s.props.title, ctx);
  const body = t(s.props.body, ctx);
  if (!title && !body) {
    if (!ctx.preview) return null;
    return (
      <section id={id} className="w-sec">
        <div className="w-wrap">
          <Empty ctx={ctx}>Write a heading or some text for this block.</Empty>
        </div>
      </section>
    );
  }
  const centered = s.style.align === "center";
  if (s.variant === "statement") {
    return (
      <section id={id} className="w-sec">
        <div className={`w-wrap flex flex-col gap-6 ${centered ? "items-center text-center" : ""}`}>
          <Eyebrow s={s} ctx={ctx} />
          <p className="w-h2 max-w-[24ch] text-[clamp(1.7rem,4.4vw,3.4rem)]!">{rich(title || body)}</p>
          {title && body ? <Paragraphs text={body} className="w-muted max-w-[62ch]" /> : null}
        </div>
      </section>
    );
  }
  if (s.variant === "aside") {
    return (
      <section id={id} className="w-sec">
        <div className="w-wrap w-two grid gap-6 md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] md:gap-16">
          <div className="flex flex-col gap-5">
            <Eyebrow s={s} ctx={ctx} />
            {title ? <h2 className="w-h2">{rich(title)}</h2> : null}
          </div>
          {body ? <Paragraphs text={body} className="w-muted" /> : null}
        </div>
      </section>
    );
  }
  const inner = (
    <>
      <Eyebrow s={s} ctx={ctx} />
      {title ? <h2 className="w-h2 mb-6">{rich(title)}</h2> : null}
      {body ? (
        <Paragraphs
          text={body}
          className={s.variant === "columns" ? "w-muted gap-10 md:columns-2 [&>p]:break-inside-avoid" : `w-muted max-w-[68ch] ${centered ? "mx-auto" : ""}`}
        />
      ) : null}
    </>
  );
  return (
    <section id={id} className="w-sec">
      <div className={`w-wrap ${centered ? "text-center" : ""}`}>
        {s.variant === "boxed" ? <div className={`w-card flex flex-col gap-3 p-8 md:p-12 ${centered ? "mx-auto max-w-[52rem]" : ""}`}>{inner}</div> : <div className="flex flex-col gap-3">{inner}</div>}
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- contact

export function Contact({ s, ctx, id }: Props) {
  const { business } = ctx.data;
  const tel = s.props.showPhone !== false ? telHref(business.phone) : null;
  const email = s.props.showEmail !== false && business.email ? business.email : null;
  const address = s.props.showAddress !== false && business.address ? business.address : null;
  const directions = address ? mapsUrl(business.address, business.lat, business.lng) : null;
  const insta = s.props.showSocial !== false ? instagramUrl(business.instagram) : null;
  const centered = s.variant === "centered" || s.style.align === "center";
  const items = [
    address ? { k: "Address", v: <span style={{ whiteSpace: "pre-line" }}>{address}</span> } : null,
    tel ? { k: "Phone", v: <a href={tel}>{business.phone}</a> } : null,
    email ? { k: "Email", v: <a href={`mailto:${email}`}>{email}</a> } : null,
    insta ? { k: "Instagram", v: <a href={insta} target="_blank" rel="noopener noreferrer">Follow us</a> } : null,
    business.parking ? { k: "Parking", v: business.parking } : null,
  ].filter(Boolean) as { k: string; v: React.ReactNode }[];
  if (!items.length && !ctx.preview) return null;
  if (s.variant === "cards" && items.length) return <ContactCards s={s} ctx={ctx} id={id} items={items} directions={directions} tel={tel} />;

  const details = (
    <dl className={`m-0 grid gap-5 ${centered ? "justify-items-center" : ""}`}>
      {items.map((i) => (
        <div key={i.k}>
          <dt className="w-muted text-sm font-semibold">{i.k}</dt>
          <dd className="m-0 mt-1 text-[1.05em]">{i.v}</dd>
        </div>
      ))}
    </dl>
  );
  const actions = (
    <div className={`flex flex-wrap gap-3 ${centered ? "justify-center" : ""}`}>
      {directions ? (
        <a href={directions} target="_blank" rel="noopener noreferrer" className="w-btn">
          Get directions
        </a>
      ) : null}
      {tel ? (
        <a href={tel} className="w-btn w-btn-ghost">
          Call us
        </a>
      ) : null}
    </div>
  );
  return (
    <section id={id} className="w-sec">
      <div className={`w-wrap ${centered ? "flex flex-col items-center text-center" : "w-two grid gap-10 md:grid-cols-2"}`}>
        <div className={`flex flex-col gap-4 ${centered ? "items-center" : ""}`}>
          <Eyebrow s={s} ctx={ctx} />
          <h2 className="w-h2">{rich(t(s.props.title, ctx) || "Find us")}</h2>
          {t(s.props.intro, ctx) ? <p className="w-lead">{rich(t(s.props.intro, ctx))}</p> : null}
          {!centered ? actions : null}
        </div>
        <div className={centered ? "mt-8 flex flex-col gap-8" : ""}>
          {items.length ? details : <Empty ctx={ctx}>Add your address and phone number to your business profile.</Empty>}
          {centered ? actions : null}
        </div>
      </div>
    </section>
  );
}
