// The richer layouts and sections the premium templates are built from:
// editorial and collage heroes, numbered service rows, bento galleries,
// feature and number sections, a moving strip, and more. Like the basic
// sections, each draws from saved settings and the business's live WHA data,
// and none of them needs JavaScript in the browser.
import Image from "next/image";
import { fill } from "@/lib/site/doc";
import { DAY_ORDER, durationLabel, mapsUrl, priceLabel, telHref, timeLabel, usableImages } from "./format";
import { BookLink, Empty, Eyebrow, Heading, Paragraphs, Stars, list, str, t, type Props } from "./parts";
import { plain, rich } from "./rich";

type QA = { q: string; a: string };
const pairs = (v: unknown): QA[] => (Array.isArray(v) ? (v as QA[]).filter((i) => i && (i.q?.trim() || i.a?.trim())) : []);
const two = (n: number) => String(n).padStart(2, "0");

// ---------------------------------------------------------------- hero

export function HeroPremium({ s, ctx, id }: Props) {
  const { business } = ctx.data;
  const images = usableImages(list(s.props.images).length ? list(s.props.images) : business.photos);
  const headline = t(s.props.headline, ctx) || business.name;
  const sub = t(s.props.subheadline, ctx);
  const eyebrow = plain(t(s.props.eyebrow, ctx));
  const primary = str(s.props.primaryLabel) || "Book now";
  const secondary = str(s.props.secondary);
  const tel = telHref(business.phone);
  const rating = s.props.showRating && business.rating && business.reviewCount ? business.rating : null;
  const secondaryLink =
    secondary === "call" && tel ? { href: tel, label: "Call us" }
    : secondary === "services" && ctx.anchorFor("services") ? { href: `#${ctx.anchorFor("services")}`, label: "See services" }
    : secondary === "contact" && ctx.anchorFor("contact") ? { href: `#${ctx.anchorFor("contact")}`, label: "Find us" }
    : null;
  const buttons = (onMedia: boolean, center = false) => (
    <div className={`flex flex-wrap gap-3 ${center ? "justify-center" : ""}`}>
      <BookLink ctx={ctx} label={primary} />
      {secondaryLink ? (
        <a href={secondaryLink.href} className="w-btn w-btn-ghost" style={onMedia ? { color: "#fff", borderColor: "rgba(255,255,255,0.6)" } : undefined}>
          {secondaryLink.label}
        </a>
      ) : null}
    </div>
  );
  const ratingLine = (onMedia: boolean) =>
    rating ? (
      <p className={`m-0 text-sm font-semibold ${onMedia ? "text-white/90" : "w-muted"}`}>
        <Stars rating={rating} /> {rating.toFixed(1)} · {business.reviewCount} review{business.reviewCount === 1 ? "" : "s"}
      </p>
    ) : null;
  const letter = (
    <div className="grid size-full place-items-center font-[family-name:var(--s-heading-font)] text-[5rem] text-[var(--c-muted)]">{business.name.slice(0, 1)}</div>
  );

  // A very large headline, the words and buttons under it, then one wide photo.
  if (s.variant === "editorial") {
    const centered = s.style.align === "center";
    return (
      <section id={id} className="w-sec pb-0">
        <div className="w-wrap flex flex-col gap-8">
          <div className={`flex flex-col gap-5 ${centered ? "items-center text-center" : ""}`}>
            {eyebrow ? <p className="w-pill">{eyebrow}</p> : null}
            <h1 className="w-h1 w-h1-xl max-w-[16ch]">{rich(headline)}</h1>
          </div>
          <div className={`flex flex-col gap-6 ${centered ? "items-center text-center" : "md:flex-row md:items-end md:justify-between"}`}>
            <div className="flex max-w-[46ch] flex-col gap-3">
              {sub ? <p className="w-lead">{rich(sub)}</p> : null}
              {ratingLine(false)}
            </div>
            {buttons(false, centered)}
          </div>
        </div>
        <div className="w-wrap mt-10 md:mt-14">
          <div className="w-img aspect-[4/3] md:aspect-[21/9]">
            {images[0] ? <Image src={images[0]} alt={business.name} fill priority sizes="100vw" className="object-cover" /> : letter}
          </div>
        </div>
      </section>
    );
  }

  // Words on one side, three photos stepped beside them.
  if (s.variant === "collage") {
    const [a, b, c] = images;
    return (
      <section id={id} className="w-sec overflow-hidden">
        <div className="w-wrap w-two grid items-center gap-10 md:grid-cols-[minmax(0,6fr)_minmax(0,5fr)] md:gap-14">
          <div className="flex flex-col gap-5">
            {eyebrow ? <p className="w-pill">{eyebrow}</p> : null}
            <h1 className="w-h1">{rich(headline)}</h1>
            {sub ? <p className="w-lead">{rich(sub)}</p> : null}
            <div className="mt-1">{buttons(false)}</div>
            {ratingLine(false)}
          </div>
          {b ? (
            <div className="grid grid-cols-2 gap-3 sm:gap-4">
              <div className="w-img mt-10 aspect-[3/4] sm:mt-16">
                <Image src={a} alt={business.name} fill priority sizes="(min-width: 768px) 25vw, 50vw" className="object-cover" />
              </div>
              <div className="flex flex-col gap-3 sm:gap-4">
                <div className={`w-img ${c ? "aspect-square" : "aspect-[3/4]"}`}>
                  <Image src={b} alt="" fill priority sizes="(min-width: 768px) 25vw, 50vw" className="object-cover" />
                </div>
                {c ? (
                  <div className="w-img aspect-[4/5]">
                    <Image src={c} alt="" fill sizes="(min-width: 768px) 25vw, 50vw" className="object-cover" />
                  </div>
                ) : null}
              </div>
            </div>
          ) : (
            <div className="w-img aspect-[4/5]">{a ? <Image src={a} alt={business.name} fill priority sizes="(min-width: 768px) 45vw, 100vw" className="object-cover" /> : letter}</div>
          )}
        </div>
      </section>
    );
  }

  // "framed": the photo sits inside the page with rounded corners, the words
  // over its lower edge and a small card with the rating and a button.
  const height = { medium: "min-h-[62svh]", tall: "min-h-[78svh]", screen: "min-h-[92svh]" }[str(s.props.height)] ?? "min-h-[78svh]";
  const overlay = Math.min(80, Math.max(0, Number(s.props.overlay) || 0)) / 100;
  if (!images[0]) {
    return (
      <section id={id} className="w-sec">
        <div className="w-wrap flex flex-col gap-5">
          {eyebrow ? <p className="w-pill">{eyebrow}</p> : null}
          <h1 className="w-h1">{rich(headline)}</h1>
          {sub ? <p className="w-lead">{rich(sub)}</p> : null}
          {buttons(false)}
        </div>
      </section>
    );
  }
  return (
    <section id={id} className="px-[max(10px,1.2vw)] pt-[max(10px,1.2vw)]" style={{ background: "var(--c-bg)" }}>
      <div className={`relative isolate flex items-end overflow-hidden ${height}`} style={{ borderRadius: "calc(var(--s-radius) * 1.5)", background: "#0b0f14" }}>
        <Image src={images[0]} alt={business.name} fill priority sizes="100vw" className="object-cover" />
        <div
          className="absolute inset-0 z-[1]"
          style={{ background: `linear-gradient(180deg, rgba(0,0,0,${(overlay * 0.35).toFixed(2)}) 0%, rgba(0,0,0,${Math.min(0.9, overlay + 0.25).toFixed(2)}) 100%)` }}
          aria-hidden="true"
        />
        <div className="w-wrap w-on-media relative z-10 grid items-end gap-8 py-10 text-white md:grid-cols-[minmax(0,1fr)_auto] md:py-14">
          <div className="flex max-w-[44rem] flex-col gap-5">
            {eyebrow ? <p className="w-pill border-white/50 text-white">{eyebrow}</p> : null}
            <h1 className="w-h1">{rich(headline)}</h1>
            {sub ? <p className="text-[1.15em] text-white/90">{rich(sub)}</p> : null}
            <div className="mt-1">{buttons(true)}</div>
          </div>
          {rating || business.city ? (
            <div
              className="flex w-full max-w-[280px] flex-col gap-2 border border-white/20 bg-white/12 p-5 backdrop-blur-md max-md:hidden"
              style={{ borderRadius: "var(--s-radius)" }}>
              {rating ? (
                <>
                  <span className="font-[family-name:var(--s-heading-font)] text-[2.4em] leading-none">{rating.toFixed(1)}</span>
                  <Stars rating={rating} />
                  <span className="text-sm text-white/85">
                    from {business.reviewCount} review{business.reviewCount === 1 ? "" : "s"}
                  </span>
                </>
              ) : (
                <>
                  <span className="text-sm text-white/85">Find us in</span>
                  <span className="font-[family-name:var(--s-heading-font)] text-[1.6em] leading-tight">{business.city}</span>
                </>
              )}
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- services

/** Services as large numbered rows. */
export function ServicesIndex({ s, ctx, id }: Props) {
  const services = ctx.data.booking?.services ?? [];
  const showPrices = s.props.showPrices !== false;
  const showDuration = s.props.showDuration !== false;
  const showBook = s.props.showBook !== false && !!ctx.data.booking;
  return (
    <section id={id} className="w-sec">
      <div className="w-wrap">
        <Heading s={s} ctx={ctx} />
        <ol className="m-0 list-none border-t border-[var(--c-line)] p-0">
          {services.map((svc, i) => {
            const duration = showDuration ? durationLabel(svc) : null;
            return (
              <li key={svc.id} className="w-row grid grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-5 gap-y-2 border-b border-[var(--c-line)] py-6 md:grid-cols-[4rem_minmax(0,1fr)_auto_auto] md:gap-x-8 md:py-7">
                <span className="w-muted font-[family-name:var(--s-heading-font)] text-[0.95em] tabular-nums" aria-hidden="true">
                  {two(i + 1)}
                </span>
                <div className="min-w-0">
                  <h3 className="w-h3 text-[1.35em]!">{svc.name}</h3>
                  {svc.description ? <p className="w-muted mt-1.5 line-clamp-2 max-w-[60ch] text-[0.95em]">{svc.description}</p> : null}
                </div>
                <div className="col-start-2 flex items-baseline gap-3 md:col-start-auto md:flex-col md:items-end md:gap-0.5">
                  {showPrices ? <span className="text-[1.1em] font-semibold">{priceLabel(svc)}</span> : null}
                  {duration ? <span className="w-muted text-[0.9em]">{duration}</span> : null}
                </div>
                {showBook ? (
                  <div className="col-start-2 md:col-start-auto">
                    <BookLink ctx={ctx} label="Book" ghost />
                  </div>
                ) : null}
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- about

/** A tall photo with a second one overlapping its corner, beside the story. */
export function AboutOverlap({ s, ctx, id }: Props) {
  const { business } = ctx.data;
  const body = t(s.props.body, ctx) || business.about;
  const own = usableImages(list(s.props.image));
  const photos = usableImages(business.photos);
  const first = own[0] ?? photos[1] ?? photos[0];
  const second = own[1] ?? photos.find((p) => p !== first) ?? null;
  return (
    <section id={id} className="w-sec">
      <div className="w-wrap w-two grid items-center gap-12 md:grid-cols-2 md:gap-20">
        <div className="relative pb-10 pr-8 sm:pb-14 sm:pr-14">
          <div className="w-img aspect-[4/5]">
            <Image src={first} alt={business.name} fill sizes="(min-width: 768px) 45vw, 100vw" className="object-cover" />
          </div>
          {second ? (
            // .w-img is position:relative, so the overlap is done by a wrapper.
            <div className="absolute right-0 bottom-0 w-[46%] p-[6px] sm:p-[10px]" style={{ background: "var(--c-bg)", borderRadius: "calc(var(--s-radius) + 8px)" }}>
              <div className="w-img aspect-square">
                <Image src={second} alt="" fill sizes="(min-width: 768px) 22vw, 46vw" className="object-cover" />
              </div>
            </div>
          ) : null}
        </div>
        <div className="flex max-w-[58ch] flex-col gap-5">
          <Eyebrow s={s} ctx={ctx} />
          <h2 className="w-h2">{rich(t(s.props.title, ctx) || "About us")}</h2>
          <Paragraphs text={body} className="w-muted" />
          {s.props.showButton === true ? (
            <div className="mt-1">
              <BookLink ctx={ctx} label="Book now" />
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- gallery

/** One large photo with smaller ones around it. */
export function GalleryBento({ images, alt }: { images: string[]; alt: (i: number) => string }) {
  const shown = images.slice(0, 9);
  // Positions repeat every six: a big square, two small, a wide one, two small.
  const span = (i: number) => (i % 6 === 0 ? "col-span-2 row-span-2" : i % 6 === 3 ? "col-span-2" : "");
  return (
    <div className="grid auto-rows-[38vw] grid-cols-2 gap-3 sm:gap-4 md:auto-rows-[clamp(140px,17vw,250px)] md:grid-cols-4">
      {shown.map((src, i) => (
        <div key={src + i} className={`w-img ${span(i)}`}>
          <Image src={src} alt={alt(i)} fill sizes={i % 6 === 0 ? "(min-width: 768px) 50vw, 100vw" : "(min-width: 768px) 25vw, 50vw"} className="w-zoom object-cover" />
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- hours

/** Opening hours beside the address and phone, as one "visit us" block. */
export function HoursSplit({ s, ctx, id }: Props) {
  const { business } = ctx.data;
  const hours = ctx.data.hours!;
  const note = t(s.props.note, ctx);
  const days = DAY_ORDER.map((d) => hours.days.find((x) => x.day === d) ?? { day: d, open: false, from: "", to: "" });
  const tel = telHref(business.phone);
  const directions = business.address ? mapsUrl(business.address, business.lat, business.lng) : null;
  return (
    <section id={id} className="w-sec">
      <div className="w-wrap w-two grid gap-10 md:grid-cols-2 md:gap-16">
        <div>
          <Heading s={s} ctx={ctx} fallback="Opening hours" />
          {hours.is24_7 ? (
            <p className="w-h3">Open 24 hours, 7 days</p>
          ) : (
            <table className="w-full border-collapse">
              <caption className="sr-only">Opening hours</caption>
              <tbody>
                {days.map((d) => (
                  <tr key={d.day} className="border-b border-[var(--c-line)]">
                    <th scope="row" className="py-3 pr-6 text-left font-semibold">
                      {d.day}
                    </th>
                    <td className={`py-3 text-right tabular-nums ${d.open ? "" : "w-muted"}`}>
                      {d.open && d.from && d.to ? `${timeLabel(d.from)} – ${timeLabel(d.to)}` : "Closed"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {note ? <p className="w-muted mt-5 text-[0.95em]">{note}</p> : null}
        </div>
        <div className="w-card flex flex-col gap-6 self-start p-7 md:p-9">
          <h3 className="w-h3 text-[1.4em]!">Visit {business.name}</h3>
          <dl className="m-0 grid gap-5">
            {business.address ? (
              <div>
                <dt className="w-muted text-sm font-semibold">Address</dt>
                <dd className="m-0 mt-1" style={{ whiteSpace: "pre-line" }}>
                  {business.address}
                </dd>
              </div>
            ) : null}
            {tel ? (
              <div>
                <dt className="w-muted text-sm font-semibold">Phone</dt>
                <dd className="m-0 mt-1">
                  <a href={tel}>{business.phone}</a>
                </dd>
              </div>
            ) : null}
            {business.parking ? (
              <div>
                <dt className="w-muted text-sm font-semibold">Parking</dt>
                <dd className="m-0 mt-1">{business.parking}</dd>
              </div>
            ) : null}
          </dl>
          <div className="flex flex-wrap gap-3">
            <BookLink ctx={ctx} label="Book now" />
            {directions ? (
              <a href={directions} target="_blank" rel="noopener noreferrer" className="w-btn w-btn-ghost">
                Get directions
              </a>
            ) : null}
          </div>
        </div>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- reviews

/** One review set large, with the rating, beside a few more. */
export function ReviewsFeatured({ s, ctx, id }: Props) {
  const { business } = ctx.data;
  const min = Number(str(s.props.minRating) || "1");
  const max = Math.max(1, Number(s.props.max) || 6);
  const reviews = ctx.data.reviews.filter((r) => r.rating >= min && r.text.trim()).slice(0, max);
  const [lead, ...rest] = reviews;
  return (
    <section id={id} className="w-sec">
      <div className="w-wrap w-two grid gap-12 md:grid-cols-[minmax(0,6fr)_minmax(0,5fr)] md:gap-16">
        <div className="flex flex-col gap-6">
          <Heading s={{ ...s, style: { ...s.style, align: "left" } }} ctx={ctx} fallback="What customers say" bare />
          <figure className="m-0 flex flex-col gap-5">
            <span className="w-quote mt-4" aria-hidden="true">
              &ldquo;
            </span>
            <blockquote className="m-0">
              <p className="font-[family-name:var(--s-heading-font)] text-[clamp(1.35rem,2.6vw,2.1rem)] leading-[1.3]">{lead.text}</p>
            </blockquote>
            <figcaption className="flex flex-wrap items-center gap-3 font-semibold">
              <Stars rating={lead.rating} />
              <span>{lead.name}</span>
            </figcaption>
          </figure>
          {business.rating && business.reviewCount ? (
            <p className="w-muted m-0 border-t border-[var(--c-line)] pt-5 text-[0.95em]">
              Rated <strong className="text-[var(--c-text)]">{business.rating.toFixed(1)} out of 5</strong> from {business.reviewCount} review
              {business.reviewCount === 1 ? "" : "s"} on{" "}
              <a href={business.whaUrl} target="_blank" rel="noopener noreferrer">
                What&apos;s Happening Australia
              </a>
            </p>
          ) : null}
        </div>
        {rest.length ? (
          <div className="flex flex-col gap-4">
            {rest.slice(0, 3).map((r, i) => (
              <figure key={i} className="w-card m-0 flex flex-col gap-3 p-6">
                <Stars rating={r.rating} />
                <blockquote className="m-0">
                  <p className="line-clamp-4">&ldquo;{r.text}&rdquo;</p>
                </blockquote>
                <figcaption className="w-muted text-sm font-semibold">{r.name}</figcaption>
              </figure>
            ))}
          </div>
        ) : null}
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- team

/** Tall portraits with the name over the photo. */
export function TeamPortraits({ s, ctx, id }: Props) {
  const team = ctx.data.team.filter((m) => m.name);
  return (
    <section id={id} className="w-sec">
      <div className="w-wrap">
        <Heading s={s} ctx={ctx} fallback="Meet the team" />
        <div className={`w-grid grid grid-cols-2 gap-4 md:grid-cols-3 md:gap-6 ${team.length === 4 || team.length >= 7 ? "lg:grid-cols-4" : ""}`}>
          {team.map((m, i) => (
            <article key={i} className="w-img relative aspect-[3/4]">
              {m.image ? (
                <Image src={m.image} alt={m.name} fill sizes="(min-width: 768px) 33vw, 50vw" className="w-zoom object-cover" />
              ) : (
                <div className="grid size-full place-items-center font-[family-name:var(--s-heading-font)] text-[4rem] text-[var(--c-muted)]" aria-hidden="true">
                  {m.name.slice(0, 1)}
                </div>
              )}
              <div
                className={`absolute inset-x-0 bottom-0 flex flex-col gap-0.5 p-4 sm:p-5 ${m.image ? "text-white" : ""}`}
                style={m.image ? { background: "linear-gradient(180deg, transparent, rgba(0,0,0,.78))", paddingTop: "3.5rem" } : undefined}>
                <h3 className="w-h3 text-[1.15em]!">{m.name}</h3>
                {m.title ? <p className={`text-[0.9em] ${m.image ? "text-white/85" : "w-muted"}`}>{m.title}</p> : null}
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- faq

/** The heading stays on the left while the questions scroll on the right. */
export function FaqSplit({ s, ctx, id }: Props) {
  const items = pairs(s.props.items).filter((i) => i.q.trim());
  const tel = telHref(ctx.data.business.phone);
  return (
    <section id={id} className="w-sec">
      <div className="w-wrap w-two grid items-start gap-10 md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] md:gap-16">
        <div className="flex flex-col gap-5 md:sticky md:top-28">
          <Heading s={{ ...s, style: { ...s.style, align: "left" } }} ctx={ctx} fallback="Questions" bare />
          {tel ? (
            <p className="w-muted m-0">
              Something else? Call us on <a href={tel}>{ctx.data.business.phone}</a>.
            </p>
          ) : null}
        </div>
        <div className="divide-y divide-[var(--c-line)] border-y border-[var(--c-line)]">
          {items.map((i, n) => (
            <details key={n} className="group py-5" open={n === 0}>
              <summary className="flex items-center justify-between gap-6 text-[1.08em] font-semibold">
                <span>{rich(fill(i.q, ctx.fillCtx))}</span>
                <span aria-hidden="true" className="text-[1.4em] leading-none transition-transform group-open:rotate-45">
                  +
                </span>
              </summary>
              <div className="w-muted mt-3 max-w-[64ch]">
                <Paragraphs text={fill(i.a, ctx.fillCtx)} />
              </div>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- call to action

/** "image": words over a full-width photo. "card": a large rounded panel in the brand colour. */
export function CtaPremium({ s, ctx, id, button }: Props & { button: React.ReactNode }) {
  const { business } = ctx.data;
  const title = t(s.props.title, ctx) || "Ready when you are";
  const body = t(s.props.body, ctx);
  const eyebrow = plain(t(s.props.eyebrow, ctx));
  const image = usableImages(list(s.props.image))[0] ?? usableImages(business.photos)[0];
  if (s.variant === "image" && image) {
    return (
      <section id={id} className="relative isolate overflow-hidden" style={{ background: "#0b0f14" }}>
        <Image src={image} alt="" fill sizes="100vw" className="object-cover" />
        <div className="absolute inset-0 z-[1] bg-black/60" aria-hidden="true" />
        <div className="w-wrap w-on-media relative z-10 flex flex-col items-center gap-5 py-[calc(var(--w-pad)*1.25)] text-center text-white">
          {eyebrow ? <p className="w-pill border-white/50 text-white">{eyebrow}</p> : null}
          <h2 className="w-h2 max-w-[20ch]">{rich(title)}</h2>
          {body ? <p className="max-w-[52ch] text-[1.12em] text-white/90">{rich(body)}</p> : null}
          <div className="mt-1">{button}</div>
        </div>
      </section>
    );
  }
  return (
    <section id={id} className="w-sec">
      <div className="w-wrap">
        <div
          className="w-panel relative isolate flex flex-col items-start gap-6 overflow-hidden p-8 sm:p-12 md:flex-row md:items-center md:justify-between md:p-16"
          style={{ borderRadius: "calc(var(--s-radius) * 1.6)" }}>
          <div className="flex max-w-[40rem] flex-col gap-4">
            {eyebrow ? <p className="w-eyebrow">{eyebrow}</p> : null}
            <h2 className="w-h2">{rich(title)}</h2>
            {body ? <p className="w-lead">{rich(body)}</p> : null}
          </div>
          <div className="shrink-0">{button}</div>
        </div>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- contact

export function ContactCards({
  s,
  ctx,
  id,
  items,
  directions,
  tel,
}: Props & { items: { k: string; v: React.ReactNode }[]; directions: string | null; tel: string | null }) {
  return (
    <section id={id} className="w-sec">
      <div className="w-wrap">
        <Heading s={s} ctx={ctx} fallback="Find us" />
        <div className="w-grid grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {items.slice(0, 4).map((i) => (
            <div key={i.k} className="w-card flex flex-col gap-2 p-6">
              <span className="w-eyebrow">{i.k}</span>
              <span className="text-[1.05em]">{i.v}</span>
            </div>
          ))}
        </div>
        <div className={`mt-8 flex flex-wrap gap-3 ${s.style.align === "center" ? "justify-center" : ""}`}>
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
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- why choose us

export function Features({ s, ctx, id }: Props) {
  const { business } = ctx.data;
  const items = pairs(s.props.items).map((i) => ({ q: fill(i.q ?? "", ctx.fillCtx), a: fill(i.a ?? "", ctx.fillCtx) }));
  if (!items.length) {
    if (!ctx.preview) return null;
    return (
      <section id={id} className="w-sec">
        <div className="w-wrap">
          <Heading s={s} ctx={ctx} />
          <Empty ctx={ctx}>Add a few short points in the editor.</Empty>
        </div>
      </section>
    );
  }
  const cols = items.length === 2 || items.length === 4 ? "sm:grid-cols-2 lg:grid-cols-4" : "sm:grid-cols-2 lg:grid-cols-3";
  const two2 = items.length === 2 ? "sm:grid-cols-2" : cols;

  if (s.variant === "split") {
    const image = usableImages(list(s.props.image))[0] ?? usableImages(business.photos)[2] ?? usableImages(business.photos)[0];
    return (
      <section id={id} className="w-sec">
        <div className={`w-wrap w-two grid items-center gap-12 ${image ? "md:grid-cols-2 md:gap-16" : ""}`}>
          {image ? (
            <div className="w-img aspect-[4/5] md:aspect-[5/6]">
              <Image src={image} alt="" fill sizes="(min-width: 768px) 50vw, 100vw" className="object-cover" />
            </div>
          ) : null}
          <div>
            <Heading s={{ ...s, style: { ...s.style, align: "left" } }} ctx={ctx} />
            <ul className="m-0 flex list-none flex-col gap-6 p-0">
              {items.map((i, n) => (
                <li key={n} className="flex gap-4">
                  <span className="w-tick mt-0.5" aria-hidden="true">
                    ✓
                  </span>
                  <div>
                    <h3 className="w-h3 text-[1.1em]!">{rich(i.q)}</h3>
                    {i.a ? <p className="w-muted mt-1">{rich(i.a)}</p> : null}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>
    );
  }

  let body: React.ReactNode;
  if (s.variant === "numbered") {
    body = (
      <ol className={`w-grid m-0 grid list-none gap-x-8 gap-y-10 p-0 ${two2}`}>
        {items.map((i, n) => (
          <li key={n} className="flex flex-col gap-3 border-t-2 border-[var(--c-mark)] pt-5">
            <span className="font-[family-name:var(--s-heading-font)] text-[2.4em] leading-none text-[var(--c-mark)] tabular-nums" aria-hidden="true">
              {two(n + 1)}
            </span>
            <h3 className="w-h3 text-[1.2em]!">{rich(i.q)}</h3>
            {i.a ? <p className="w-muted">{rich(i.a)}</p> : null}
          </li>
        ))}
      </ol>
    );
  } else if (s.variant === "columns") {
    body = (
      <ul className={`w-grid m-0 grid list-none gap-x-10 gap-y-8 p-0 ${two2}`}>
        {items.map((i, n) => (
          <li key={n} className="flex flex-col gap-2 border-t border-[var(--c-line)] pt-5">
            <h3 className="w-h3 text-[1.15em]!">{rich(i.q)}</h3>
            {i.a ? <p className="w-muted">{rich(i.a)}</p> : null}
          </li>
        ))}
      </ul>
    );
  } else {
    body = (
      <ul className={`w-grid m-0 grid list-none gap-5 p-0 ${two2}`}>
        {items.map((i, n) => (
          <li key={n} className="w-card flex flex-col gap-3 p-7">
            <span className="w-tick" aria-hidden="true">
              ✓
            </span>
            <h3 className="w-h3 text-[1.15em]!">{rich(i.q)}</h3>
            {i.a ? <p className="w-muted">{rich(i.a)}</p> : null}
          </li>
        ))}
      </ul>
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

// ---------------------------------------------------------------- numbers

/** Real figures from WHA (rating, reviews, services, team), then the business's own. */
export function Stats({ s, ctx, id }: Props) {
  const { business, booking, team } = ctx.data;
  const real: { n: string; label: string }[] = [];
  if (s.props.showRating !== false && business.rating && business.reviewCount) real.push({ n: business.rating.toFixed(1), label: "average rating out of 5" });
  if (s.props.showReviews !== false && business.reviewCount > 0) real.push({ n: String(business.reviewCount), label: business.reviewCount === 1 ? "customer review" : "customer reviews" });
  const serviceCount = booking?.services.length ?? 0;
  if (s.props.showServices !== false && serviceCount > 1) real.push({ n: String(serviceCount), label: "services to book" });
  const teamCount = team.filter((m) => m.name).length;
  if (s.props.showTeam !== false && teamCount > 1) real.push({ n: String(teamCount), label: "people on the team" });
  const own = pairs(s.props.items).map((i) => ({ n: plain(fill(i.q ?? "", ctx.fillCtx)), label: plain(fill(i.a ?? "", ctx.fillCtx)) }));
  const stats = [...own, ...real].filter((x) => x.n).slice(0, 4);
  const hasHeading = !!(t(s.props.title, ctx) || t(s.props.eyebrow, ctx));

  if (!stats.length) {
    if (!ctx.preview) return null;
    return (
      <section id={id} className="w-sec">
        <div className="w-wrap">
          <Empty ctx={ctx}>Your rating, reviews, services and team size appear here once you have them. You can also add numbers of your own.</Empty>
        </div>
      </section>
    );
  }
  const cols = { 1: "", 2: "grid-cols-2", 3: "grid-cols-2 md:grid-cols-3", 4: "grid-cols-2 md:grid-cols-4" }[stats.length];
  const number = (x: (typeof stats)[number]) => (
    <>
      <dt className="w-muted text-[0.95em]">{x.label}</dt>
      <dd className="m-0 font-[family-name:var(--s-heading-font)] text-[clamp(2.2rem,5vw,3.6rem)] leading-none font-[number:var(--s-heading-weight)] tabular-nums">{x.n}</dd>
    </>
  );
  const grid =
    s.variant === "cards" ? (
      <dl className={`w-grid m-0 grid gap-4 ${cols}`}>
        {stats.map((x, i) => (
          <div key={i} className="w-card flex flex-col-reverse gap-2 p-6 md:p-8">
            {number(x)}
          </div>
        ))}
      </dl>
    ) : (
      <dl className={`m-0 grid gap-x-8 gap-y-10 ${cols}`}>
        {stats.map((x, i) => (
          <div key={i} className={`flex flex-col-reverse gap-2 ${s.style.align === "center" ? "items-center text-center" : "border-l border-[var(--c-line)] pl-6"}`}>
            {number(x)}
          </div>
        ))}
      </dl>
    );

  if (s.variant === "split" && hasHeading) {
    return (
      <section id={id} className="w-sec">
        <div className="w-wrap w-two grid items-center gap-10 md:grid-cols-[minmax(0,4fr)_minmax(0,7fr)] md:gap-16">
          <Heading s={{ ...s, style: { ...s.style, align: "left" } }} ctx={ctx} bare />
          {grid}
        </div>
      </section>
    );
  }
  return (
    <section id={id} className="w-sec" style={hasHeading ? undefined : { paddingBlock: "calc(var(--w-pad) * 0.7)" }}>
      <div className="w-wrap">
        <Heading s={s} ctx={ctx} />
        {grid}
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- moving strip

const SPEED: Record<string, number> = { slow: 5, normal: 3.2, fast: 2 };

/** A strip of words that glides sideways. Stops for visitors who ask for less motion. */
export function Marquee({ s, ctx, id }: Props) {
  const custom = str(s.props.text)
    .split(/\n|,/)
    .map((w) => plain(fill(w.trim(), ctx.fillCtx)))
    .filter(Boolean);
  const services = (ctx.data.booking?.services ?? []).map((x) => x.name);
  const words = (str(s.props.source) === "custom" && custom.length ? custom : services.length ? services : custom).slice(0, 14);
  if (!words.length) {
    if (!ctx.preview) return null;
    return (
      <section id={id} className="w-sec">
        <div className="w-wrap">
          <Empty ctx={ctx}>Add services to your WHA catalog, or type your own words for the strip.</Empty>
        </div>
      </section>
    );
  }
  // Enough copies to fill a wide screen; the track is two identical halves so the loop has no jump.
  const half = Array.from({ length: Math.max(2, Math.ceil(10 / words.length)) }, () => words).flat();
  const seconds = Math.round(half.join(" ").length * (SPEED[str(s.props.speed)] ?? SPEED.normal) * 0.12 + 12);
  const run = (hidden: boolean) => (
    <ul className="m-0 flex shrink-0 list-none items-center p-0" aria-hidden={hidden || undefined}>
      {half.map((w, i) => (
        <li key={i} className="flex items-center whitespace-nowrap">
          <span className={s.variant === "outline" ? "w-outline" : undefined}>{w}</span>
          <span className="mx-[0.9em] text-[0.5em] text-[var(--c-mark)]" aria-hidden="true">
            ✦
          </span>
        </li>
      ))}
    </ul>
  );
  return (
    <section id={id} className="w-sec overflow-hidden" style={{ paddingBlock: "calc(var(--w-pad) * 0.32)" }} aria-label="Our services">
      <div
        className="w-marquee flex w-max font-[family-name:var(--s-heading-font)] text-[clamp(1.6rem,4.2vw,3.4rem)] leading-none font-[number:var(--s-heading-weight)] [letter-spacing:var(--s-heading-tracking)] [text-transform:var(--s-heading-case)]"
        style={{ animationDuration: `${seconds}s` }}>
        {run(false)}
        {run(true)}
      </div>
    </section>
  );
}
