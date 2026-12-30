// Business websites: fonts, colours and the other site-wide styles a business
// can change without code. Shared by the editor (browser) and the site pages
// (server), so nothing here may import server code.

export const FONT_KEYS = [
  "jakarta",
  "bricolage",
  "inter",
  "dmsans",
  "manrope",
  "poppins",
  "nunito",
  "worksans",
  "playfair",
  "fraunces",
  "lora",
  "dmserif",
  "cormorant",
  "oswald",
  "bebas",
  "archivo",
  "outfit",
  "spacegrotesk",
  "syne",
  "instrument",
  "marcellus",
] as const;
export type FontKey = (typeof FONT_KEYS)[number];

type FontInfo = {
  label: string;
  group: "Sans serif" | "Serif" | "Display";
  /** CSS variable set by next/font (see app/site/[slug]/fonts.ts). */
  cssVar: string;
  /** Weights the font actually has; other weights fall back to the nearest. */
  weights: number[];
};

const RANGE = [300, 400, 500, 600, 700, 800];

export const FONTS: Record<FontKey, FontInfo> = {
  jakarta: { label: "Plus Jakarta Sans", group: "Sans serif", cssVar: "--font-jakarta", weights: RANGE },
  bricolage: { label: "Bricolage Grotesque", group: "Sans serif", cssVar: "--font-bricolage", weights: RANGE },
  inter: { label: "Inter", group: "Sans serif", cssVar: "--site-font-inter", weights: RANGE },
  dmsans: { label: "DM Sans", group: "Sans serif", cssVar: "--site-font-dmsans", weights: RANGE },
  manrope: { label: "Manrope", group: "Sans serif", cssVar: "--site-font-manrope", weights: RANGE },
  poppins: { label: "Poppins", group: "Sans serif", cssVar: "--site-font-poppins", weights: RANGE },
  nunito: { label: "Nunito", group: "Sans serif", cssVar: "--site-font-nunito", weights: RANGE },
  worksans: { label: "Work Sans", group: "Sans serif", cssVar: "--site-font-worksans", weights: RANGE },
  playfair: { label: "Playfair Display", group: "Serif", cssVar: "--site-font-playfair", weights: [400, 500, 600, 700, 800] },
  fraunces: { label: "Fraunces", group: "Serif", cssVar: "--site-font-fraunces", weights: RANGE },
  lora: { label: "Lora", group: "Serif", cssVar: "--site-font-lora", weights: [400, 500, 600, 700] },
  dmserif: { label: "DM Serif Display", group: "Serif", cssVar: "--site-font-dmserif", weights: [400] },
  cormorant: { label: "Cormorant Garamond", group: "Serif", cssVar: "--site-font-cormorant", weights: [300, 400, 500, 600, 700] },
  oswald: { label: "Oswald", group: "Display", cssVar: "--site-font-oswald", weights: [300, 400, 500, 600, 700] },
  bebas: { label: "Bebas Neue", group: "Display", cssVar: "--site-font-bebas", weights: [400] },
  archivo: { label: "Archivo Black", group: "Display", cssVar: "--site-font-archivo", weights: [400] },
  outfit: { label: "Outfit", group: "Sans serif", cssVar: "--site-font-outfit", weights: RANGE },
  spacegrotesk: { label: "Space Grotesk", group: "Sans serif", cssVar: "--site-font-spacegrotesk", weights: [300, 400, 500, 600, 700] },
  syne: { label: "Syne", group: "Display", cssVar: "--site-font-syne", weights: [400, 500, 600, 700, 800] },
  instrument: { label: "Instrument Serif", group: "Serif", cssVar: "--site-font-instrument", weights: [400] },
  marcellus: { label: "Marcellus", group: "Serif", cssVar: "--site-font-marcellus", weights: [400] },
};

export const fontStack = (key: FontKey) =>
  `var(${FONTS[key].cssVar}), ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif`;

export type SiteColors = {
  background: string;
  surface: string;
  text: string;
  muted: string;
  line: string;
  accent: string;
};

export type SiteTheme = {
  mode: "light" | "dark";
  colors: SiteColors;
  headingFont: FontKey;
  bodyFont: FontKey;
  /** Body text size in px. */
  baseSize: number;
  /** How much bigger each heading level is than the one below. */
  headingScale: number;
  headingWeight: number;
  bodyWeight: number;
  headingCase: "none" | "uppercase";
  /** Letter spacing for headings, in em. */
  headingTracking: number;
  lineHeight: number;
  /** Corner radius of cards and images, in px. */
  radius: number;
  buttonShape: "pill" | "rounded" | "square";
  spacing: "compact" | "comfortable" | "airy";
  width: "narrow" | "normal" | "wide";
  /** How cards look: a thin outline, a soft filled panel, or lifted with a shadow. */
  cardStyle: "outline" | "soft" | "elevated";
  /** How ==highlighted== words in headings look. */
  markStyle: "color" | "italic" | "underline" | "highlight";
  /** Sections fade up as they scroll into view (off for visitors who ask for less motion). */
  motion: "none" | "reveal";
  /** A soft glow of the brand colour behind the first section. */
  glow: boolean;
};

export const LIGHT: SiteColors = {
  background: "#ffffff",
  surface: "#f4f6f8",
  text: "#111827",
  muted: "#4b5563",
  line: "#e5e7eb",
  accent: "#0b2545",
};

export const DARK: SiteColors = {
  background: "#0f1218",
  surface: "#181d26",
  text: "#f3f4f6",
  muted: "#a7b0bd",
  line: "#2a3140",
  accent: "#f3f4f6",
};

export const DEFAULT_THEME: SiteTheme = {
  mode: "light",
  colors: LIGHT,
  headingFont: "bricolage",
  bodyFont: "jakarta",
  baseSize: 17,
  headingScale: 1.25,
  headingWeight: 700,
  bodyWeight: 400,
  headingCase: "none",
  headingTracking: -0.01,
  lineHeight: 1.6,
  radius: 14,
  buttonShape: "pill",
  spacing: "comfortable",
  width: "normal",
  cardStyle: "outline",
  markStyle: "color",
  motion: "none",
  glow: false,
};

export const THEME_LIMITS = {
  baseSize: [14, 21],
  headingScale: [1.1, 1.5],
  headingWeight: [300, 900],
  bodyWeight: [300, 600],
  headingTracking: [-0.05, 0.15],
  lineHeight: [1.3, 1.9],
  radius: [0, 32],
} as const;

const HEX = /^#[0-9a-f]{6}$/;

export const isHex = (v: unknown): v is string => typeof v === "string" && HEX.test(v.toLowerCase());

function luminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  const ch = [n >> 16, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}

/** Text colour that stays readable on the given background: near-black or white, whichever contrasts more. */
export const readableOn = (hex: string) => {
  const l = luminance(hex);
  return (l + 0.05) / (luminance("#0b0f14") + 0.05) >= 1.05 / (l + 0.05) ? "#0b0f14" : "#ffffff";
};

/** WCAG contrast ratio between two colours. */
export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const clamp = (n: unknown, [min, max]: readonly [number, number], fallback: number) => {
  const v = typeof n === "number" && Number.isFinite(n) ? n : fallback;
  return Math.min(max, Math.max(min, v));
};
const pick = <T extends string>(v: unknown, options: readonly T[], fallback: T): T =>
  options.includes(v as T) ? (v as T) : fallback;

/** Any input to a complete, safe theme. Unknown or out-of-range values fall back to defaults. */
export function cleanTheme(input: unknown): SiteTheme {
  const t = (input && typeof input === "object" ? input : {}) as Partial<SiteTheme>;
  const mode = pick(t.mode, ["light", "dark"] as const, "light");
  const base = mode === "dark" ? DARK : LIGHT;
  const c = (t.colors && typeof t.colors === "object" ? t.colors : {}) as Partial<SiteColors>;
  const color = (k: keyof SiteColors) => (isHex(c[k]) ? c[k]!.toLowerCase() : base[k]);
  return {
    mode,
    colors: {
      background: color("background"),
      surface: color("surface"),
      text: color("text"),
      muted: color("muted"),
      line: color("line"),
      accent: color("accent"),
    },
    headingFont: pick(t.headingFont, FONT_KEYS, DEFAULT_THEME.headingFont),
    bodyFont: pick(t.bodyFont, FONT_KEYS, DEFAULT_THEME.bodyFont),
    baseSize: Math.round(clamp(t.baseSize, THEME_LIMITS.baseSize, DEFAULT_THEME.baseSize)),
    headingScale: Math.round(clamp(t.headingScale, THEME_LIMITS.headingScale, DEFAULT_THEME.headingScale) * 100) / 100,
    headingWeight: Math.round(clamp(t.headingWeight, THEME_LIMITS.headingWeight, DEFAULT_THEME.headingWeight) / 100) * 100,
    bodyWeight: Math.round(clamp(t.bodyWeight, THEME_LIMITS.bodyWeight, DEFAULT_THEME.bodyWeight) / 100) * 100,
    headingCase: pick(t.headingCase, ["none", "uppercase"] as const, DEFAULT_THEME.headingCase),
    headingTracking: Math.round(clamp(t.headingTracking, THEME_LIMITS.headingTracking, DEFAULT_THEME.headingTracking) * 100) / 100,
    lineHeight: Math.round(clamp(t.lineHeight, THEME_LIMITS.lineHeight, DEFAULT_THEME.lineHeight) * 100) / 100,
    radius: Math.round(clamp(t.radius, THEME_LIMITS.radius, DEFAULT_THEME.radius)),
    buttonShape: pick(t.buttonShape, ["pill", "rounded", "square"] as const, DEFAULT_THEME.buttonShape),
    spacing: pick(t.spacing, ["compact", "comfortable", "airy"] as const, DEFAULT_THEME.spacing),
    width: pick(t.width, ["narrow", "normal", "wide"] as const, DEFAULT_THEME.width),
    cardStyle: pick(t.cardStyle, ["outline", "soft", "elevated"] as const, DEFAULT_THEME.cardStyle),
    markStyle: pick(t.markStyle, ["color", "italic", "underline", "highlight"] as const, DEFAULT_THEME.markStyle),
    motion: pick(t.motion, ["none", "reveal"] as const, DEFAULT_THEME.motion),
    glow: typeof t.glow === "boolean" ? t.glow : DEFAULT_THEME.glow,
  };
}

/** The CSS custom properties a theme sets on the site's root element. */
export function themeVars(theme: SiteTheme): Record<string, string> {
  const { colors } = theme;
  const pad = { compact: "56px", comfortable: "88px", airy: "128px" }[theme.spacing];
  const width = { narrow: "960px", normal: "1180px", wide: "1360px" }[theme.width];
  const button = { pill: "999px", rounded: `${Math.min(theme.radius, 14)}px`, square: "0px" }[theme.buttonShape];
  const r = theme.headingScale;
  return {
    "--s-bg": colors.background,
    "--s-surface": colors.surface,
    "--s-text": colors.text,
    "--s-muted": colors.muted,
    "--s-line": colors.line,
    "--s-accent": colors.accent,
    "--s-on-accent": readableOn(colors.accent),
    "--s-heading-font": fontStack(theme.headingFont),
    "--s-body-font": fontStack(theme.bodyFont),
    "--s-base": `${theme.baseSize}px`,
    "--s-h1": `clamp(${(theme.baseSize * r ** 3).toFixed(1)}px, 6vw, ${(theme.baseSize * r ** 5.5).toFixed(1)}px)`,
    "--s-h2": `clamp(${(theme.baseSize * r ** 2.2).toFixed(1)}px, 4vw, ${(theme.baseSize * r ** 3.6).toFixed(1)}px)`,
    "--s-h3": `${(theme.baseSize * r).toFixed(1)}px`,
    "--s-heading-weight": String(theme.headingWeight),
    "--s-body-weight": String(theme.bodyWeight),
    "--s-heading-case": theme.headingCase,
    "--s-heading-tracking": `${theme.headingTracking}em`,
    "--s-leading": String(theme.lineHeight),
    "--s-radius": `${theme.radius}px`,
    "--s-button-radius": button,
    "--s-section-y": pad,
    "--s-width": width,
    "--s-card-border": theme.cardStyle === "outline" ? "1px" : "0px",
    "--s-card-shadow":
      theme.cardStyle === "elevated"
        ? theme.mode === "dark"
          ? "0 1px 0 rgba(255,255,255,.06) inset, 0 18px 40px -18px rgba(0,0,0,.7)"
          : "0 1px 2px rgba(15,23,42,.06), 0 18px 40px -20px rgba(15,23,42,.22)"
        : "none",
  };
}
