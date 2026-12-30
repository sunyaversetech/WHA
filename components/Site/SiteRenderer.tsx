// Draws a business website from its document and live data. Used on the
// server for visitors and in the browser for the editor's live preview, so
// it imports nothing server-only.
import Image from "next/image";
import type { CSSProperties } from "react";
import { fill } from "@/lib/site/doc";
import type { Section, SectionStyle } from "@/lib/site/sections";
import { fontStack, themeVars } from "@/lib/site/theme";
import { categoryWord, telHref, usableImages } from "./format";
import { Features, Marquee, Stats } from "./SitePremium";
import { About, Booking, Contact, Cta, Faq, Gallery, Hero, Hours, Reviews, Services, Team, TextBlock, type Ctx } from "./SiteSections";
import type { SiteData } from "./types";

const SITE_CSS = `
.wsite{background:var(--s-bg);color:var(--s-text);font-family:var(--s-body-font);font-size:var(--s-base);font-weight:var(--s-body-weight);line-height:var(--s-leading);-webkit-font-smoothing:antialiased;min-height:100svh}
.wsite *{box-sizing:border-box}
.wsite .w-sec{background:var(--c-bg);color:var(--c-text);padding-block:var(--w-pad)}
.wsite .w-wrap{width:100%;max-width:var(--s-width);margin-inline:auto;padding-inline:max(20px,4vw)}
.wsite .w-h1,.wsite .w-h2,.wsite .w-h3{font-family:var(--s-heading-font);font-weight:var(--s-heading-weight);text-transform:var(--s-heading-case);letter-spacing:var(--s-heading-tracking);line-height:1.08;margin:0;text-wrap:balance}
.wsite .w-h1{font-size:var(--s-h1)}
.wsite .w-h2{font-size:calc(var(--s-h2) * var(--w-title,1))}
.wsite .w-h3{font-size:var(--s-h3);line-height:1.25}
.wsite .w-muted{color:var(--c-muted)}
.wsite .w-lead{font-size:1.12em;color:var(--c-muted);max-width:62ch;text-wrap:pretty}
.wsite .w-card{background:var(--c-card);border:var(--s-card-border,1px) solid var(--c-line);border-radius:var(--s-radius);box-shadow:var(--s-card-shadow,none)}
.wsite .w-img{border-radius:var(--s-radius);overflow:hidden;position:relative;background:var(--c-card)}
.wsite .w-btn{display:inline-flex;align-items:center;justify-content:center;gap:.5em;min-height:48px;padding:0 1.5em;border-radius:var(--s-button-radius);background:var(--c-btn-bg);color:var(--c-btn-text);border:2px solid var(--c-btn-bg);font-family:var(--s-body-font);font-weight:600;font-size:max(15px,.95em);line-height:1.2;text-decoration:none;text-transform:none;letter-spacing:0;transition:transform .2s ease,opacity .2s ease;cursor:pointer}
.wsite .w-btn:hover{transform:translateY(-1px);opacity:.92}
.wsite .w-btn-ghost{background:transparent;color:var(--c-text);border-color:color-mix(in srgb,var(--c-text) 40%,transparent)}
.wsite a:not(.w-btn){color:inherit;text-underline-offset:.2em}
.wsite :focus-visible{outline:3px solid var(--c-btn-bg);outline-offset:3px}
.wsite p{margin:0;text-wrap:pretty}
.wsite details>summary{cursor:pointer;list-style:none}
.wsite details>summary::-webkit-details-marker{display:none}
@media (min-width:1024px){
.wsite [data-cols="2"] .w-grid{grid-template-columns:repeat(2,minmax(0,1fr))}
.wsite [data-cols="3"] .w-grid{grid-template-columns:repeat(3,minmax(0,1fr))}
.wsite [data-cols="4"] .w-grid{grid-template-columns:repeat(4,minmax(0,1fr))}
.wsite [data-cols="2"] .w-cols{columns:2}
.wsite [data-cols="3"] .w-cols{columns:3}
.wsite [data-cols="4"] .w-cols{columns:4}
}
@media (min-width:768px){
.wsite [data-flip] .w-two{direction:rtl}
.wsite [data-flip] .w-two>*{direction:ltr}
}
.wsite [data-shape="landscape"] .w-img[class*="aspect-"]{aspect-ratio:4/3}
.wsite [data-shape="square"] .w-img[class*="aspect-"]{aspect-ratio:1/1}
.wsite [data-shape="portrait"] .w-img[class*="aspect-"]{aspect-ratio:3/4}
.wsite [data-wide="full"] .w-wrap{padding-inline:max(16px,2vw)}
.wsite .w-h1-xl{font-size:calc(var(--s-h1) * 1.22);line-height:1}
.wsite .w-eyebrow{display:flex;align-items:center;gap:.7em;margin:0;font-size:max(12px,.78em);font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:var(--c-mark)}
.wsite .w-eyebrow::before{content:"";width:1.8em;height:2px;background:currentColor;flex:none}
.wsite .w-center .w-eyebrow,.wsite .w-eyebrow.w-center{justify-content:center}
.wsite .w-pill{display:inline-flex;align-self:flex-start;align-items:center;gap:.5em;margin:0;padding:.45em 1em;border:1px solid color-mix(in srgb,var(--c-text) 22%,transparent);border-radius:999px;font-size:max(12px,.8em);font-weight:600;letter-spacing:.06em;text-transform:uppercase}
.wsite .text-center>.w-pill,.wsite .items-center>.w-pill{align-self:center}
.wsite .w-mark{color:var(--c-mark)}
.wsite[data-mark="italic"] .w-mark{font-style:italic;font-weight:400}
.wsite[data-mark="underline"] .w-mark{color:inherit;text-decoration:underline;text-decoration-color:var(--c-mark);text-decoration-thickness:.09em;text-underline-offset:.14em}
.wsite[data-mark="highlight"] .w-mark{color:inherit;background:linear-gradient(transparent 58%,color-mix(in srgb,var(--c-mark) 38%,transparent) 58%);padding-inline:.06em}
.wsite .w-on-media{--c-mark:#fff}
.wsite .w-on-media .w-mark{color:#fff}
.wsite[data-mark="color"] .w-on-media .w-mark{font-style:italic}
.wsite .w-zoom{transition:transform .6s cubic-bezier(.2,.7,.2,1)}
.wsite .w-img:hover .w-zoom{transform:scale(1.04)}
.wsite .w-row{transition:padding-left .25s ease}
.wsite .w-row:hover{padding-left:.5rem}
.wsite .w-quote{font-family:var(--s-heading-font);font-size:5em;line-height:.6;height:.45em;color:var(--c-mark)}
.wsite .w-tick{display:grid;place-items:center;flex:none;width:2em;height:2em;border-radius:999px;background:color-mix(in srgb,var(--c-mark) 16%,transparent);color:var(--c-mark);font-size:.9em;font-weight:700}
.wsite .w-panel{background:linear-gradient(135deg,var(--s-accent),color-mix(in srgb,var(--s-accent) 62%,#000));color:var(--s-on-accent);--c-text:var(--s-on-accent);--c-muted:color-mix(in srgb,var(--s-on-accent) 82%,transparent);--c-mark:var(--s-on-accent);--c-btn-bg:var(--s-on-accent);--c-btn-text:var(--s-accent)}
.wsite .w-panel::after{content:"";position:absolute;z-index:-1;right:-8%;top:-60%;width:46%;aspect-ratio:1;border-radius:50%;background:color-mix(in srgb,var(--s-on-accent) 14%,transparent);filter:blur(10px)}
.wsite .w-outline{color:transparent;-webkit-text-stroke:1px var(--c-text)}
.wsite .w-marquee{animation:w-marquee 40s linear infinite}
.wsite .w-marquee:hover{animation-play-state:paused}
@keyframes w-marquee{to{transform:translateX(-50%)}}
.wsite .w-glow>.w-sec{background:radial-gradient(60% 55% at 88% 0%,color-mix(in srgb,var(--s-accent) 24%,transparent),transparent 70%),radial-gradient(45% 45% at 4% 18%,color-mix(in srgb,var(--s-accent) 13%,transparent),transparent 70%),var(--c-bg)}
@supports (animation-timeline:view()){
@media (prefers-reduced-motion:no-preference){
.wsite[data-motion="reveal"] main>div+div .w-wrap>*{animation:w-rise linear both;animation-timeline:view();animation-range:entry 0% entry 32%}
}}
@keyframes w-rise{from{opacity:0;transform:translateY(26px)}to{opacity:1;transform:none}}
@media (prefers-reduced-motion:reduce){.wsite *{transition:none!important;scroll-behavior:auto!important}.wsite .w-marquee{animation:none;flex-wrap:wrap;width:auto}.wsite .w-marquee>ul[aria-hidden]{display:none}.wsite .w-marquee>ul{flex-wrap:wrap;row-gap:.4em;padding-inline:max(20px,4vw)}}
`;

/** A section style with nothing switched on, for the header and footer. */
const PLAIN = { titleScale: 1, font: "", width: "normal", columns: "", flip: false, imageShape: "" } as const;

const PADDING: Record<SectionStyle["padding"], string> = {
  compact: "calc(var(--s-section-y) * 0.6)",
  normal: "var(--s-section-y)",
  spacious: "calc(var(--s-section-y) * 1.4)",
};

/** Colours a section's content uses, from its background choice. */
function sectionVars(style: SectionStyle): CSSProperties {
  const base: Record<string, string> = { "--w-pad": PADDING[style.padding], "--w-title": String(style.titleScale), "--c-mark": "var(--s-accent)" };
  if (style.font) base["--s-heading-font"] = fontStack(style.font);
  if (style.width !== "normal") base["--s-width"] = { narrow: "860px", wide: "1440px", full: "100%" }[style.width];
  switch (style.background) {
    case "gradient":
      return { ...base, "--c-bg": "linear-gradient(135deg, var(--s-accent), color-mix(in srgb, var(--s-accent) 62%, #000))", "--c-text": "var(--s-on-accent)", "--c-muted": "color-mix(in srgb, var(--s-on-accent) 82%, transparent)", "--c-line": "color-mix(in srgb, var(--s-on-accent) 25%, transparent)", "--c-card": "color-mix(in srgb, var(--s-on-accent) 10%, transparent)", "--c-btn-bg": "var(--s-on-accent)", "--c-btn-text": "var(--s-accent)", "--c-mark": "var(--s-on-accent)" } as CSSProperties;
    case "alt":
      return { ...base, "--c-bg": "var(--s-surface)", "--c-text": "var(--s-text)", "--c-muted": "var(--s-muted)", "--c-line": "var(--s-line)", "--c-card": "var(--s-bg)", "--c-btn-bg": "var(--s-accent)", "--c-btn-text": "var(--s-on-accent)" } as CSSProperties;
    case "accent":
      return { ...base, "--c-bg": "var(--s-accent)", "--c-text": "var(--s-on-accent)", "--c-muted": "color-mix(in srgb, var(--s-on-accent) 80%, transparent)", "--c-line": "color-mix(in srgb, var(--s-on-accent) 25%, transparent)", "--c-card": "color-mix(in srgb, var(--s-on-accent) 8%, var(--s-accent))", "--c-btn-bg": "var(--s-on-accent)", "--c-btn-text": "var(--s-accent)", "--c-mark": "var(--s-on-accent)" } as CSSProperties;
    case "inverse":
      return { ...base, "--c-bg": "var(--s-text)", "--c-text": "var(--s-bg)", "--c-muted": "color-mix(in srgb, var(--s-bg) 78%, transparent)", "--c-line": "color-mix(in srgb, var(--s-bg) 22%, transparent)", "--c-card": "color-mix(in srgb, var(--s-bg) 6%, var(--s-text))", "--c-btn-bg": "var(--s-accent)", "--c-btn-text": "var(--s-on-accent)", "--c-mark": "color-mix(in srgb, var(--s-accent) 55%, var(--s-bg))" } as CSSProperties;
    default:
      return { ...base, "--c-bg": "var(--s-bg)", "--c-text": "var(--s-text)", "--c-muted": "var(--s-muted)", "--c-line": "var(--s-line)", "--c-card": "var(--s-surface)", "--c-btn-bg": "var(--s-accent)", "--c-btn-text": "var(--s-on-accent)" } as CSSProperties;
  }
}

const RENDER: Record<Section["type"], (p: { s: Section; ctx: Ctx; id: string }) => React.ReactNode> = {
  hero: Hero,
  booking: Booking,
  services: Services,
  about: About,
  gallery: Gallery,
  hours: Hours,
  reviews: Reviews,
  team: Team,
  faq: Faq,
  cta: Cta,
  text: TextBlock,
  contact: Contact,
  features: Features,
  stats: Stats,
  marquee: Marquee,
};

/** Header links, in page order: the first section of each of these types. */
const NAV: Partial<Record<Section["type"], string>> = {
  services: "Services",
  about: "About",
  gallery: "Gallery",
  team: "Team",
  reviews: "Reviews",
  hours: "Hours",
  faq: "Questions",
  contact: "Contact",
};

export default function SiteRenderer({ data, preview = false, selected }: { data: SiteData; preview?: boolean; selected?: string | null }) {
  const { doc, business } = data;
  const sections = doc.sections.filter((s) => !s.hidden);

  // Anchor ids: the first section of a type gets the type's name ("book" for booking).
  const anchors = new Map<string, string>();
  const firstOfType = new Map<Section["type"], string>();
  for (const s of sections) {
    if (!firstOfType.has(s.type)) {
      const id = s.type === "booking" ? "book" : s.type;
      firstOfType.set(s.type, id);
      anchors.set(s.id, id);
    } else {
      anchors.set(s.id, s.id);
    }
  }

  const hasBookingSection = firstOfType.has("booking");
  const tel = telHref(business.phone);
  const [bookHref, bookExternal] =
    hasBookingSection && (data.booking || business.bookingLink)
      ? ["#book", false]
      : business.bookingLink
        ? [business.bookingLink, true]
        : firstOfType.has("contact")
          ? ["#contact", false]
          : [tel ?? "#", false];

  const ctx: Ctx = {
    data,
    theme: doc.theme,
    fillCtx: { name: business.name, city: business.city, category: categoryWord(business.category) },
    preview,
    bookHref,
    bookExternal,
    anchorFor: (type) => firstOfType.get(type) ?? null,
  };

  const navLinks = sections
    .filter((s) => NAV[s.type] && anchors.get(s.id) === firstOfType.get(s.type))
    .map((s) => ({ href: `#${anchors.get(s.id)}`, label: NAV[s.type]! }));

  const { header } = doc;
  const logo = business.logo && usableImages([business.logo])[0];
  const links = header.showLinks && header.variant !== "minimal" && navLinks.length ? navLinks : [];
  const brand = (
    <a href="#top" className="flex min-w-0 items-center gap-3 no-underline">
      {logo ? (
        <span className="relative size-10 shrink-0 overflow-hidden rounded-full">
          <Image src={logo} alt="" fill sizes="40px" className="object-cover" />
        </span>
      ) : null}
      <span className="truncate font-[family-name:var(--s-heading-font)] text-[1.15em] font-[number:var(--s-heading-weight)] [letter-spacing:var(--s-heading-tracking)] [text-transform:var(--s-heading-case)]">
        {business.name}
      </span>
    </a>
  );
  // On phones the header button moves into the menu (the hero has its own); from small tablets up it shows.
  const cta = header.ctaLabel ? (
    // The wrapper does the hiding: .wsite .w-btn sets display and would win over a class on the link.
    <span className={`shrink-0 ${links.length ? "max-sm:hidden" : ""}`}>
      <a href={bookHref} className="w-btn min-h-[42px] px-[1.1em]" {...(bookExternal ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
        {header.ctaLabel}
      </a>
    </span>
  ) : null;
  const desktopLinks = links.length ? (
    <ul className="m-0 hidden list-none items-center gap-6 p-0 text-[0.95em] lg:flex">
      {links.map((l) => (
        <li key={l.href}>
          <a href={l.href} className="no-underline hover:underline">
            {l.label}
          </a>
        </li>
      ))}
    </ul>
  ) : null;
  const mobileMenu = links.length ? (
    <details className="relative lg:hidden">
      <summary className="rounded-[var(--s-button-radius)] border border-[var(--c-line)] px-4 py-2 text-[0.95em] font-semibold">Menu</summary>
      <ul className="absolute right-0 z-50 mt-2 w-56 list-none rounded-[var(--s-radius)] border border-[var(--c-line)] bg-[var(--c-bg)] p-2 shadow-lg">
        {links.map((l) => (
          <li key={l.href}>
            <a href={l.href} className="block rounded-md px-3 py-2.5 no-underline hover:bg-[var(--c-card)]">
              {l.label}
            </a>
          </li>
        ))}
        {header.ctaLabel ? (
          <li className="mt-1 sm:hidden">
            <a href={bookHref} className="w-btn w-full" {...(bookExternal ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
              {header.ctaLabel}
            </a>
          </li>
        ) : null}
      </ul>
    </details>
  ) : null;

  const year = new Date().getFullYear();
  const footerNote = fill(doc.footer.note, ctx.fillCtx);

  return (
    <div id="top" data-wha-site className="wsite" data-mark={doc.theme.markStyle} data-motion={preview ? "none" : doc.theme.motion} style={themeVars(doc.theme) as CSSProperties}>
      <style dangerouslySetInnerHTML={{ __html: SITE_CSS }} />
      <a
        href="#content"
        className="sr-only z-[100] rounded-md bg-[var(--s-text)] px-4 py-2 text-[var(--s-bg)] focus:not-sr-only focus:fixed focus:top-3 focus:left-3">
        Skip to content
      </a>
      <header
        className={`${header.sticky ? "sticky top-0" : "relative"} z-40 border-b border-[var(--c-line)] bg-[color-mix(in_srgb,var(--c-bg)_92%,transparent)] backdrop-blur-md`}
        style={sectionVars({ background: "page", padding: "normal", align: "left", ...PLAIN })}>
        {header.variant === "centered" ? (
          <div className="w-wrap flex flex-col items-center gap-3 py-4">
            <div className="flex w-full items-center justify-between gap-4 lg:justify-center">
              {brand}
              <div className="flex items-center gap-2 lg:hidden">
                {mobileMenu}
                {cta}
              </div>
            </div>
            <div className="hidden items-center gap-8 lg:flex">
              {desktopLinks}
              {cta}
            </div>
          </div>
        ) : (
          <div className="w-wrap flex h-[72px] items-center justify-between gap-3 sm:gap-6">
            {brand}
            <div className="flex shrink-0 items-center gap-6">
              {desktopLinks}
              <div className="flex items-center gap-2">
                {mobileMenu}
                {cta}
              </div>
            </div>
          </div>
        )}
      </header>

      <main id="content">
        {sections.map((s, index) => {
          const Render = RENDER[s.type];
          const isSelected = preview && selected === s.id;
          const glow = index === 0 && doc.theme.glow && (s.style.background === "page" || s.style.background === "alt");
          return (
            <div
              key={s.id}
              data-section-id={s.id}
              data-cols={s.style.columns || undefined}
              data-flip={s.style.flip ? "" : undefined}
              data-shape={s.style.imageShape || undefined}
              data-wide={s.style.width === "full" ? "full" : undefined}
              style={sectionVars(s.style)}
              className={[isSelected ? "relative outline-3 outline-offset-[-3px] outline-[#3b82f6]" : "", glow ? "w-glow" : ""].join(" ").trim() || undefined}>
              <Render s={s} ctx={ctx} id={anchors.get(s.id)!} />
            </div>
          );
        })}
        {preview && sections.length === 0 ? (
          <div className="w-wrap py-32 text-center text-[var(--s-muted)]">Add a section to start your website.</div>
        ) : null}
      </main>

      <footer
        className="w-sec"
        style={sectionVars({ background: doc.theme.mode === "dark" ? "alt" : "inverse", padding: "compact", align: "left", ...PLAIN })}>
        <div className="w-wrap flex flex-col gap-4 text-[0.92em] md:flex-row md:items-center md:justify-between">
          <div className="flex flex-col gap-1">
            <span className="font-semibold">
              © {year} {business.name}
            </span>
            {footerNote ? <span className="w-muted">{footerNote}</span> : null}
          </div>
          <a href={business.whaUrl} target="_blank" rel="noopener noreferrer" className="w-muted">
            Bookings by What&apos;s Happening Australia
          </a>
        </div>
      </footer>
    </div>
  );
}
