// Draws a business website from its document and live data. Used on the
// server for visitors and in the browser for the editor's live preview, so
// it imports nothing server-only.
import Image from "next/image";
import type { CSSProperties } from "react";
import { fill } from "@/lib/site/doc";
import type { Section, SectionStyle } from "@/lib/site/sections";
import { themeVars } from "@/lib/site/theme";
import { categoryWord, telHref, usableImages } from "./format";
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
.wsite .w-card{background:var(--c-card);border:1px solid var(--c-line);border-radius:var(--s-radius)}
.wsite .w-img{border-radius:var(--s-radius);overflow:hidden;position:relative;background:var(--c-card)}
.wsite .w-btn{display:inline-flex;align-items:center;justify-content:center;gap:.5em;min-height:48px;padding:0 1.5em;border-radius:var(--s-button-radius);background:var(--c-btn-bg);color:var(--c-btn-text);border:2px solid var(--c-btn-bg);font-family:var(--s-body-font);font-weight:600;font-size:max(15px,.95em);line-height:1.2;text-decoration:none;text-transform:none;letter-spacing:0;transition:transform .2s ease,opacity .2s ease;cursor:pointer}
.wsite .w-btn:hover{transform:translateY(-1px);opacity:.92}
.wsite .w-btn-ghost{background:transparent;color:var(--c-text);border-color:color-mix(in srgb,var(--c-text) 40%,transparent)}
.wsite a:not(.w-btn){color:inherit;text-underline-offset:.2em}
.wsite :focus-visible{outline:3px solid var(--c-btn-bg);outline-offset:3px}
.wsite p{margin:0;text-wrap:pretty}
.wsite details>summary{cursor:pointer;list-style:none}
.wsite details>summary::-webkit-details-marker{display:none}
@media (prefers-reduced-motion:reduce){.wsite *{transition:none!important;scroll-behavior:auto!important}}
`;

const PADDING: Record<SectionStyle["padding"], string> = {
  compact: "calc(var(--s-section-y) * 0.6)",
  normal: "var(--s-section-y)",
  spacious: "calc(var(--s-section-y) * 1.4)",
};

/** Colours a section's content uses, from its background choice. */
function sectionVars(style: SectionStyle): CSSProperties {
  const base = { "--w-pad": PADDING[style.padding], "--w-title": String(style.titleScale) };
  switch (style.background) {
    case "alt":
      return { ...base, "--c-bg": "var(--s-surface)", "--c-text": "var(--s-text)", "--c-muted": "var(--s-muted)", "--c-line": "var(--s-line)", "--c-card": "var(--s-bg)", "--c-btn-bg": "var(--s-accent)", "--c-btn-text": "var(--s-on-accent)" } as CSSProperties;
    case "accent":
      return { ...base, "--c-bg": "var(--s-accent)", "--c-text": "var(--s-on-accent)", "--c-muted": "color-mix(in srgb, var(--s-on-accent) 80%, transparent)", "--c-line": "color-mix(in srgb, var(--s-on-accent) 25%, transparent)", "--c-card": "color-mix(in srgb, var(--s-on-accent) 8%, var(--s-accent))", "--c-btn-bg": "var(--s-on-accent)", "--c-btn-text": "var(--s-accent)" } as CSSProperties;
    case "inverse":
      return { ...base, "--c-bg": "var(--s-text)", "--c-text": "var(--s-bg)", "--c-muted": "color-mix(in srgb, var(--s-bg) 78%, transparent)", "--c-line": "color-mix(in srgb, var(--s-bg) 22%, transparent)", "--c-card": "color-mix(in srgb, var(--s-bg) 6%, var(--s-text))", "--c-btn-bg": "var(--s-accent)", "--c-btn-text": "var(--s-on-accent)" } as CSSProperties;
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
    <div id="top" data-wha-site className="wsite" style={themeVars(doc.theme) as CSSProperties}>
      <style dangerouslySetInnerHTML={{ __html: SITE_CSS }} />
      <a
        href="#content"
        className="sr-only z-[100] rounded-md bg-[var(--s-text)] px-4 py-2 text-[var(--s-bg)] focus:not-sr-only focus:fixed focus:top-3 focus:left-3">
        Skip to content
      </a>
      <header
        className={`${header.sticky ? "sticky top-0" : "relative"} z-40 border-b border-[var(--c-line)] bg-[color-mix(in_srgb,var(--c-bg)_92%,transparent)] backdrop-blur-md`}
        style={sectionVars({ background: "page", padding: "normal", align: "left", titleScale: 1 })}>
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
        {sections.map((s) => {
          const Render = RENDER[s.type];
          const isSelected = preview && selected === s.id;
          return (
            <div
              key={s.id}
              data-section-id={s.id}
              style={sectionVars(s.style)}
              className={isSelected ? "relative outline-3 outline-offset-[-3px] outline-[#3b82f6]" : undefined}>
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
        style={sectionVars({ background: doc.theme.mode === "dark" ? "alt" : "inverse", padding: "compact", align: "left", titleScale: 1 })}>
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
