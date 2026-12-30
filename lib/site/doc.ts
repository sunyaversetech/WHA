// Business websites: the saved document a site is drawn from. A template is
// a starting document; the business then edits it in the dashboard. No
// server imports: the editor and the site pages both use this.
import { DEFAULT_THEME, cleanTheme, type SiteTheme } from "./theme";
import { cleanSection, newSection, type Section } from "./sections";

export type SiteHeader = {
  variant: "simple" | "centered" | "minimal";
  showLinks: boolean;
  ctaLabel: string;
  sticky: boolean;
};

export type SiteFooter = {
  note: string;
};

export type SiteDoc = {
  v: 1;
  /** The template this page started from (for the picker), or null. */
  template: string | null;
  theme: SiteTheme;
  header: SiteHeader;
  footer: SiteFooter;
  sections: Section[];
};

export const MAX_SECTIONS = 24;

export const DEFAULT_HEADER: SiteHeader = { variant: "simple", showLinks: true, ctaLabel: "Book now", sticky: true };

function cleanHeader(input: unknown): SiteHeader {
  const h = (input && typeof input === "object" ? input : {}) as Partial<SiteHeader>;
  return {
    variant: (["simple", "centered", "minimal"] as const).includes(h.variant as any) ? (h.variant as SiteHeader["variant"]) : DEFAULT_HEADER.variant,
    showLinks: typeof h.showLinks === "boolean" ? h.showLinks : DEFAULT_HEADER.showLinks,
    ctaLabel: typeof h.ctaLabel === "string" ? h.ctaLabel.slice(0, 30) : DEFAULT_HEADER.ctaLabel,
    sticky: typeof h.sticky === "boolean" ? h.sticky : DEFAULT_HEADER.sticky,
  };
}

/** Any input to a complete, safe document. Sections with unknown types are dropped. */
export function cleanDoc(input: unknown): SiteDoc {
  const d = (input && typeof input === "object" ? input : {}) as Partial<SiteDoc>;
  const raw = Array.isArray(d.sections) ? d.sections.slice(0, MAX_SECTIONS) : [];
  const seen = new Set<string>();
  const sections: Section[] = [];
  raw.forEach((s, i) => {
    const clean = cleanSection(s, `section-${i}`);
    if (!clean) return;
    if (seen.has(clean.id)) clean.id = `${clean.id}-${i}`;
    seen.add(clean.id);
    sections.push(clean);
  });
  return {
    v: 1,
    template: typeof d.template === "string" ? d.template.slice(0, 60) : null,
    theme: cleanTheme(d.theme),
    header: cleanHeader(d.header),
    footer: { note: typeof d.footer?.note === "string" ? d.footer.note.slice(0, 200) : "" },
    sections,
  };
}

/** The page a business gets before choosing a template. */
export function starterDoc(): SiteDoc {
  return {
    v: 1,
    template: null,
    theme: DEFAULT_THEME,
    header: DEFAULT_HEADER,
    footer: { note: "" },
    sections: [
      newSection("hero", "split"),
      newSection("booking", "card"),
      newSection("about", "imageRight"),
      newSection("gallery", "grid"),
      newSection("reviews", "cards"),
      newSection("hours", "table"),
      newSection("contact", "split"),
    ],
  };
}

export type FillContext = { name: string; city: string; category: string };

/**
 * Fills {{name}}, {{city}} and {{category}} in template text with the
 * business's own details. A category word that starts a sentence gets a
 * capital letter ("{{category}} in {{city}}" → "Plumber in Canberra").
 */
export function fill(text: string, ctx: FillContext): string {
  return text
    .replace(/\{\{\s*name\s*\}\}/g, ctx.name)
    .replace(/\{\{\s*city\s*\}\}/g, ctx.city || "your area")
    .replace(/\{\{\s*category\s*\}\}/g, (_m, offset: number, whole: string) => {
      const word = ctx.category || "business";
      const startsSentence = offset === 0 || /[.!?]\s+$/.test(whole.slice(0, offset));
      return startsSentence ? word[0].toUpperCase() + word.slice(1) : word;
    });
}
