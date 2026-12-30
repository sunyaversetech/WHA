// Small pieces every website section shares: the context a section is drawn
// with, headings, the booking button, stars and the editor-only empty state.
import { fill, type FillContext } from "@/lib/site/doc";
import type { Section } from "@/lib/site/sections";
import type { SiteTheme } from "@/lib/site/theme";
import { plain, rich } from "./rich";
import type { SiteData } from "./types";

export type Ctx = {
  data: SiteData;
  theme: SiteTheme;
  fillCtx: FillContext;
  preview: boolean;
  /** Where "Book now" buttons go. */
  bookHref: string;
  bookExternal: boolean;
  /** Anchor id of the first section of each type ("services", "book"…). */
  anchorFor: (type: Section["type"]) => string | null;
};

export type Props = { s: Section; ctx: Ctx; id: string };

export const str = (v: unknown) => (typeof v === "string" ? v : "");
export const list = (v: unknown) => (Array.isArray(v) ? (v as string[]) : []);
export const t = (v: unknown, ctx: Ctx) => fill(str(v), ctx.fillCtx);

/** Paragraphs from text with blank lines between them. */
export function Paragraphs({ text, className }: { text: string; className?: string }) {
  const parts = text.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  return (
    <div className={className}>
      {parts.map((p, i) => (
        <p key={i} className={i ? "mt-4" : undefined} style={{ whiteSpace: "pre-line" }}>
          {rich(p)}
        </p>
      ))}
    </div>
  );
}

export function Empty({ ctx, children }: { ctx: Ctx; children: React.ReactNode }) {
  if (!ctx.preview) return null;
  return (
    <div className="rounded-[var(--s-radius)] border-2 border-dashed border-[var(--c-line)] p-6 text-center text-sm text-[var(--c-muted)]">
      {children}
      <div className="mt-1 text-xs">Visitors won&apos;t see this section until it has something to show.</div>
    </div>
  );
}

/** The small label above a heading. */
export function Eyebrow({ s, ctx }: { s: Section; ctx: Ctx }) {
  const text = t(s.props.eyebrow, ctx);
  return text ? <p className="w-eyebrow">{plain(text)}</p> : null;
}

/** A section's label, heading and intro. `bare` leaves out the bottom margin. */
export function Heading({ s, ctx, fallback, bare }: { s: Section; ctx: Ctx; fallback?: string; bare?: boolean }) {
  const title = t(s.props.title, ctx) || fallback || "";
  const intro = t(s.props.intro, ctx);
  const eyebrow = t(s.props.eyebrow, ctx);
  if (!title && !intro && !eyebrow) return null;
  return (
    <header className={`flex flex-col gap-3 ${bare ? "" : "mb-10"} ${s.style.align === "center" ? "items-center text-center" : ""}`}>
      <Eyebrow s={s} ctx={ctx} />
      {title ? <h2 className="w-h2">{rich(title)}</h2> : null}
      {intro ? <p className="w-lead">{rich(intro)}</p> : null}
    </header>
  );
}

export function BookLink({ ctx, label, ghost }: { ctx: Ctx; label: string; ghost?: boolean }) {
  return (
    <a
      href={ctx.bookHref}
      className={ghost ? "w-btn w-btn-ghost" : "w-btn"}
      {...(ctx.bookExternal ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
      {label}
    </a>
  );
}

export function Stars({ rating }: { rating: number }) {
  const full = Math.round(rating);
  return (
    <span aria-label={`${rating} out of 5 stars`} role="img" className="tracking-[0.1em] text-[#f5a524]">
      {"★★★★★".slice(0, full)}
      <span className="text-[color-mix(in_srgb,var(--c-text)_25%,transparent)]">{"★★★★★".slice(full)}</span>
    </span>
  );
}
