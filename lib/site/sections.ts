// Business websites: the sections a page is built from, the layouts each one
// offers, and the fields a business can edit. The editor builds its panels
// from these definitions and the server cleans every saved page against
// them, so adding a field here is enough for both. No server imports.
import { FONT_KEYS, type FontKey } from "./theme";

export const SECTION_TYPES = [
  "hero",
  "booking",
  "services",
  "about",
  "gallery",
  "hours",
  "reviews",
  "team",
  "faq",
  "cta",
  "text",
  "contact",
  "features",
  "stats",
  "marquee",
] as const;
export type SectionType = (typeof SECTION_TYPES)[number];

export type FieldDef =
  | { key: string; label: string; kind: "text"; max: number; placeholder?: string }
  | { key: string; label: string; kind: "textarea"; max: number; placeholder?: string }
  | { key: string; label: string; kind: "toggle" }
  | { key: string; label: string; kind: "select"; options: { value: string; label: string }[] }
  | { key: string; label: string; kind: "number"; min: number; max: number; step?: number }
  /** Image URLs, uploaded or chosen. `max` 1 means a single image. */
  | { key: string; label: string; kind: "images"; max: number; hint?: string }
  | { key: string; label: string; kind: "video"; hint?: string }
  | { key: string; label: string; kind: "url"; placeholder?: string }
  /**
   * A list of pairs: question/answer (FAQ), title/text (features) or
   * number/label (stats). `words` names the two parts in the editor.
   */
  | { key: string; label: string; kind: "qa"; max: number; words?: { item: string; q: string; a: string } };

export type SectionDef = {
  label: string;
  description: string;
  variants: { value: string; label: string }[];
  fields: FieldDef[];
  /** Fields that only apply to some layouts: field key → layouts. */
  onlyFor?: Record<string, string[]>;
  defaults: Record<string, unknown>;
};

/** Styling every section shares. */
export type SectionStyle = {
  background: "page" | "alt" | "accent" | "inverse" | "gradient";
  padding: "compact" | "normal" | "spacious";
  align: "left" | "center";
  /** Heading size relative to the theme, 0.8–1.4. */
  titleScale: number;
  /** A heading font for this section only ("" uses the site's). */
  font: FontKey | "";
  /** How wide the content runs ("normal" follows the site's page width). */
  width: "narrow" | "normal" | "wide" | "full";
  /** Cards per row on large screens ("" lets the layout decide). */
  columns: "" | "2" | "3" | "4";
  /** Swaps the two sides of a side-by-side layout. */
  flip: boolean;
  /** The shape pictures are cropped to ("" lets the layout decide). */
  imageShape: "" | "landscape" | "square" | "portrait";
};

/** Which layouts each extra style control applies to: section type → layouts. */
export const STYLE_OPTIONS: Record<"columns" | "flip" | "imageShape", Partial<Record<SectionType, string[]>>> = {
  columns: {
    services: ["cards", "pricelist"],
    reviews: ["cards", "wall"],
    team: ["grid", "portraits"],
    features: ["cards", "numbered", "columns"],
    contact: ["cards"],
    stats: ["cards"],
  },
  flip: {
    hero: ["split", "collage"],
    booking: ["split"],
    about: ["overlap"],
    hours: ["split"],
    reviews: ["featured"],
    faq: ["split"],
    cta: ["split"],
    contact: ["split"],
    features: ["split"],
    stats: ["split"],
  },
  imageShape: {
    hero: ["split"],
    about: ["imageLeft", "imageRight", "banner"],
    gallery: ["grid", "carousel"],
    team: ["grid", "portraits"],
    cta: ["split"],
    features: ["split"],
  },
};

export const DEFAULT_STYLE: SectionStyle = { background: "page", padding: "normal", align: "left", titleScale: 1, font: "", width: "normal", columns: "", flip: false, imageShape: "" };

export type Section = {
  id: string;
  type: SectionType;
  variant: string;
  hidden?: boolean;
  props: Record<string, unknown>;
  style: SectionStyle;
};

const title = (placeholder: string): FieldDef => ({ key: "title", label: "Heading", kind: "text", max: 80, placeholder });
const intro: FieldDef = { key: "intro", label: "Intro text", kind: "textarea", max: 400 };
/** A short line above the heading ("Since 2012", "Our work"). */
const eyebrow: FieldDef = { key: "eyebrow", label: "Small label above the heading", kind: "text", max: 40, placeholder: "Optional" };

export const SECTIONS: Record<SectionType, SectionDef> = {
  hero: {
    label: "Hero",
    description: "The first thing visitors see: your headline, a picture, carousel or video, and a booking button.",
    variants: [
      { value: "split", label: "Text and image side by side" },
      { value: "full", label: "Full-width image" },
      { value: "carousel", label: "Image carousel" },
      { value: "video", label: "Background video" },
      { value: "centered", label: "Text only" },
      { value: "editorial", label: "Big headline over a wide photo" },
      { value: "collage", label: "Text beside three photos" },
      { value: "framed", label: "Photo in a frame with a booking card" },
    ],
    fields: [
      eyebrow,
      { key: "headline", label: "Headline", kind: "text", max: 90, placeholder: "Your business name" },
      { key: "subheadline", label: "Text under the headline", kind: "textarea", max: 260 },
      { key: "primaryLabel", label: "Main button text", kind: "text", max: 30, placeholder: "Book now" },
      {
        key: "secondary",
        label: "Second button",
        kind: "select",
        options: [
          { value: "none", label: "None" },
          { value: "call", label: "Call us" },
          { value: "services", label: "See services" },
          { value: "contact", label: "Find us" },
        ],
      },
      { key: "images", label: "Images", kind: "images", max: 8, hint: "Leave empty to use your business photos." },
      { key: "video", label: "Video", kind: "video", hint: "MP4, up to 50 MB. Plays muted and on a loop. The first image is shown while it loads." },
      { key: "overlay", label: "Darken the picture (%)", kind: "number", min: 0, max: 80, step: 5 },
      {
        key: "height",
        label: "Height",
        kind: "select",
        options: [
          { value: "medium", label: "Medium" },
          { value: "tall", label: "Tall" },
          { value: "screen", label: "Full screen" },
        ],
      },
      { key: "showRating", label: "Show my star rating", kind: "toggle" },
    ],
    onlyFor: {
      images: ["split", "full", "carousel", "video", "editorial", "collage", "framed"],
      video: ["video"],
      overlay: ["full", "carousel", "video", "framed"],
      height: ["full", "carousel", "video", "centered", "framed"],
    },
    defaults: {
      eyebrow: "",
      headline: "{{name}}",
      subheadline: "",
      primaryLabel: "Book now",
      secondary: "call",
      images: [],
      video: "",
      overlay: 40,
      height: "tall",
      showRating: true,
    },
  },
  booking: {
    label: "Online booking",
    description: "Your services with live times. Customers pick a time, pay and book without leaving your website.",
    variants: [
      { value: "card", label: "Booking form" },
      { value: "split", label: "Text beside the form" },
    ],
    fields: [eyebrow, title("Book online"), intro],
    defaults: { eyebrow: "", title: "Book online", intro: "" },
  },
  services: {
    label: "Services",
    description: "Your services and prices, kept up to date from your WHA catalog.",
    variants: [
      { value: "cards", label: "Cards" },
      { value: "list", label: "List" },
      { value: "menu", label: "Menu" },
      { value: "index", label: "Numbered rows" },
      { value: "pricelist", label: "Two-column price list" },
    ],
    fields: [
      eyebrow,
      title("Services"),
      intro,
      { key: "showPrices", label: "Show prices", kind: "toggle" },
      { key: "showDuration", label: "Show how long each takes", kind: "toggle" },
      { key: "showBook", label: "Show a book button on each", kind: "toggle" },
    ],
    defaults: { eyebrow: "", title: "Services", intro: "", showPrices: true, showDuration: true, showBook: true },
  },
  about: {
    label: "About",
    description: "Your story in your own words.",
    variants: [
      { value: "text", label: "Text" },
      { value: "imageLeft", label: "Image on the left" },
      { value: "imageRight", label: "Image on the right" },
      { value: "overlap", label: "Two overlapping photos" },
      { value: "banner", label: "Wide photo above the text" },
    ],
    fields: [
      eyebrow,
      title("About us"),
      { key: "body", label: "Text", kind: "textarea", max: 1500, placeholder: "Leave empty to use the About text from your profile." },
      { key: "image", label: "Images", kind: "images", max: 2 },
      { key: "showButton", label: "Show a booking button", kind: "toggle" },
    ],
    onlyFor: { image: ["imageLeft", "imageRight", "overlap", "banner"] },
    defaults: { eyebrow: "", title: "About us", body: "", image: [], showButton: false },
  },
  gallery: {
    label: "Gallery",
    description: "Photos of your place, your work or your products.",
    variants: [
      { value: "grid", label: "Grid" },
      { value: "masonry", label: "Mosaic" },
      { value: "carousel", label: "Carousel" },
      { value: "bento", label: "One big photo with smaller ones" },
    ],
    fields: [
      eyebrow,
      title("Gallery"),
      { key: "images", label: "Photos", kind: "images", max: 24, hint: "Leave empty to use your business photos." },
      {
        key: "columns",
        label: "Photos per row",
        kind: "select",
        options: [
          { value: "2", label: "2" },
          { value: "3", label: "3" },
          { value: "4", label: "4" },
        ],
      },
    ],
    onlyFor: { columns: ["grid", "masonry"] },
    defaults: { eyebrow: "", title: "Gallery", images: [], columns: "3" },
  },
  hours: {
    label: "Opening hours",
    description: "Your opening hours from WHA.",
    variants: [
      { value: "table", label: "Table" },
      { value: "compact", label: "Compact" },
      { value: "split", label: "Beside your contact details" },
    ],
    fields: [eyebrow, title("Opening hours"), { key: "note", label: "Note", kind: "text", max: 160, placeholder: "Public holidays: by appointment" }],
    defaults: { eyebrow: "", title: "Opening hours", note: "" },
  },
  reviews: {
    label: "Reviews",
    description: "What customers said about you on WHA.",
    variants: [
      { value: "cards", label: "Cards" },
      { value: "carousel", label: "Carousel" },
      { value: "quote", label: "One big quote" },
      { value: "featured", label: "A big quote beside more reviews" },
      { value: "wall", label: "A wall of reviews" },
    ],
    fields: [
      eyebrow,
      title("What customers say"),
      { key: "max", label: "How many to show", kind: "number", min: 1, max: 12 },
      {
        key: "minRating",
        label: "Only show reviews with at least",
        kind: "select",
        options: [
          { value: "1", label: "Any rating" },
          { value: "4", label: "4 stars" },
          { value: "5", label: "5 stars" },
        ],
      },
    ],
    defaults: { eyebrow: "", title: "What customers say", max: 6, minRating: "4" },
  },
  team: {
    label: "Team",
    description: "The people customers will meet, from your WHA team list.",
    variants: [
      { value: "grid", label: "Grid" },
      { value: "list", label: "List" },
      { value: "portraits", label: "Large portraits" },
    ],
    fields: [eyebrow, title("Meet the team"), intro],
    defaults: { eyebrow: "", title: "Meet the team", intro: "" },
  },
  faq: {
    label: "Questions",
    description: "Answers to what customers often ask.",
    variants: [
      { value: "accordion", label: "Open and close" },
      { value: "list", label: "All open" },
      { value: "split", label: "Heading beside the questions" },
    ],
    fields: [eyebrow, title("Questions"), intro, { key: "items", label: "Questions and answers", kind: "qa", max: 12 }],
    defaults: { eyebrow: "", title: "Questions", intro: "", items: [] },
  },
  cta: {
    label: "Call to action",
    description: "A bold strip that asks visitors to do one thing.",
    variants: [
      { value: "banner", label: "Banner" },
      { value: "split", label: "With an image" },
      { value: "image", label: "Over a full-width photo" },
      { value: "card", label: "A rounded card" },
    ],
    fields: [
      eyebrow,
      title("Ready when you are"),
      { key: "body", label: "Text", kind: "textarea", max: 300 },
      { key: "buttonLabel", label: "Button text", kind: "text", max: 30, placeholder: "Book now" },
      {
        key: "action",
        label: "The button",
        kind: "select",
        options: [
          { value: "book", label: "Goes to booking" },
          { value: "call", label: "Calls you" },
          { value: "email", label: "Emails you" },
          { value: "link", label: "Opens a link" },
        ],
      },
      { key: "link", label: "Link", kind: "url", placeholder: "https://" },
      { key: "image", label: "Image", kind: "images", max: 1 },
    ],
    onlyFor: { image: ["split", "image"] },
    defaults: { eyebrow: "", title: "Ready when you are", body: "", buttonLabel: "Book now", action: "book", link: "", image: [] },
  },
  text: {
    label: "Text block",
    description: "Any extra words: policies, a story, a special offer.",
    variants: [
      { value: "plain", label: "One column" },
      { value: "columns", label: "Two columns" },
      { value: "boxed", label: "In a box" },
      { value: "statement", label: "One big statement" },
      { value: "aside", label: "Heading beside the text" },
    ],
    fields: [eyebrow, title(""), { key: "body", label: "Text", kind: "textarea", max: 3000 }],
    defaults: { eyebrow: "", title: "", body: "" },
  },
  contact: {
    label: "Contact and location",
    description: "How to reach you and where to find you.",
    variants: [
      { value: "split", label: "Details and map link" },
      { value: "centered", label: "Centred" },
      { value: "cards", label: "A card for each detail" },
    ],
    fields: [
      eyebrow,
      title("Find us"),
      intro,
      { key: "showAddress", label: "Show address", kind: "toggle" },
      { key: "showPhone", label: "Show phone", kind: "toggle" },
      { key: "showEmail", label: "Show email", kind: "toggle" },
      { key: "showSocial", label: "Show Instagram", kind: "toggle" },
    ],
    defaults: { eyebrow: "", title: "Find us", intro: "", showAddress: true, showPhone: true, showEmail: true, showSocial: true },
  },
  features: {
    label: "Why choose us",
    description: "A few short points about what makes you different, or the steps of how you work.",
    variants: [
      { value: "cards", label: "Cards" },
      { value: "numbered", label: "Numbered steps" },
      { value: "columns", label: "Plain columns" },
      { value: "split", label: "Beside a photo" },
    ],
    fields: [
      eyebrow,
      title("Why choose us"),
      intro,
      { key: "items", label: "Points", kind: "qa", max: 8, words: { item: "Point", q: "Title", a: "Text" } },
      { key: "image", label: "Image", kind: "images", max: 1 },
    ],
    onlyFor: { image: ["split"] },
    defaults: { eyebrow: "", title: "Why choose us", intro: "", items: [], image: [] },
  },
  stats: {
    label: "Numbers",
    description: "Your rating, reviews, services and team at a glance, taken from WHA, plus any numbers of your own.",
    variants: [
      { value: "row", label: "A row of numbers" },
      { value: "cards", label: "Cards" },
      { value: "split", label: "Heading beside the numbers" },
    ],
    fields: [
      eyebrow,
      title(""),
      { key: "showRating", label: "Show my star rating", kind: "toggle" },
      { key: "showReviews", label: "Show how many reviews I have", kind: "toggle" },
      { key: "showServices", label: "Show how many services I offer", kind: "toggle" },
      { key: "showTeam", label: "Show the size of my team", kind: "toggle" },
      { key: "items", label: "My own numbers", kind: "qa", max: 4, words: { item: "Number", q: "Number (for example 12 years)", a: "What it counts" } },
    ],
    defaults: { eyebrow: "", title: "", showRating: true, showReviews: true, showServices: true, showTeam: true, items: [] },
  },
  marquee: {
    label: "Moving strip",
    description: "A strip of words that glides across the page: your services, or words of your own.",
    variants: [
      { value: "solid", label: "Solid words" },
      { value: "outline", label: "Outlined words" },
    ],
    fields: [
      {
        key: "source",
        label: "Words",
        kind: "select",
        options: [
          { value: "services", label: "My service names" },
          { value: "custom", label: "My own words" },
        ],
      },
      { key: "text", label: "My own words (one per line)", kind: "textarea", max: 300 },
      {
        key: "speed",
        label: "Speed",
        kind: "select",
        options: [
          { value: "slow", label: "Slow" },
          { value: "normal", label: "Normal" },
          { value: "fast", label: "Fast" },
        ],
      },
    ],
    defaults: { source: "services", text: "", speed: "normal" },
  },
};

/** Hosts images and videos may come from: the upload bucket and the hosts next/image already allows. */
export const MEDIA_HOSTS = [
  "wha-sunya-my-uploads.s3.ap-southeast-2.amazonaws.com",
  "whaustralia.com",
  "images.pexels.com",
  "lh3.googleusercontent.com",
];
/** Videos must be our own uploads. */
export const VIDEO_HOSTS = ["wha-sunya-my-uploads.s3.ap-southeast-2.amazonaws.com"];

export function isMediaUrl(v: unknown, hosts: string[] = MEDIA_HOSTS): v is string {
  if (typeof v !== "string" || v.length > 600) return false;
  try {
    const u = new URL(v);
    return u.protocol === "https:" && hosts.includes(u.hostname);
  } catch {
    return false;
  }
}

export function isWebLink(v: unknown): v is string {
  if (typeof v !== "string" || v.length > 500) return false;
  try {
    const u = new URL(v);
    return u.protocol === "https:" || u.protocol === "http:";
  } catch {
    return false;
  }
}

const str = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\r\n/g, "\n").slice(0, max) : "");

/** One field's value, cleaned. Returns undefined to fall back to the default. */
function cleanField(def: FieldDef, value: unknown): unknown {
  switch (def.kind) {
    case "text":
    case "textarea":
      return typeof value === "string" ? str(value, def.max) : undefined;
    case "toggle":
      return typeof value === "boolean" ? value : undefined;
    case "select":
      return def.options.some((o) => o.value === value) ? value : undefined;
    case "number": {
      if (typeof value !== "number" || !Number.isFinite(value)) return undefined;
      return Math.min(def.max, Math.max(def.min, Math.round(value)));
    }
    case "images":
      return Array.isArray(value) ? value.filter((u) => isMediaUrl(u)).slice(0, def.max) : undefined;
    case "video":
      return value === "" || isMediaUrl(value, VIDEO_HOSTS) ? value : undefined;
    case "url":
      return value === "" || isWebLink(value) ? value : undefined;
    case "qa":
      return Array.isArray(value)
        ? value
            .filter((i) => i && typeof i === "object")
            .map((i: any) => ({ q: str(i.q, 200), a: str(i.a, 1200) }))
            .filter((i) => i.q.trim() || i.a.trim())
            .slice(0, def.max)
        : undefined;
  }
}

function cleanStyle(input: unknown): SectionStyle {
  const s = (input && typeof input === "object" ? input : {}) as Partial<SectionStyle>;
  const pick = <T extends string>(v: unknown, options: readonly T[], fallback: T) => (options.includes(v as T) ? (v as T) : fallback);
  const scale = typeof s.titleScale === "number" && Number.isFinite(s.titleScale) ? s.titleScale : 1;
  return {
    background: pick(s.background, ["page", "alt", "accent", "inverse", "gradient"] as const, DEFAULT_STYLE.background),
    padding: pick(s.padding, ["compact", "normal", "spacious"] as const, DEFAULT_STYLE.padding),
    align: pick(s.align, ["left", "center"] as const, DEFAULT_STYLE.align),
    titleScale: Math.round(Math.min(1.4, Math.max(0.8, scale)) * 100) / 100,
    font: (FONT_KEYS as readonly string[]).includes(s.font as string) ? (s.font as FontKey) : "",
    width: pick(s.width, ["narrow", "normal", "wide", "full"] as const, DEFAULT_STYLE.width),
    columns: pick(s.columns, ["", "2", "3", "4"] as const, DEFAULT_STYLE.columns),
    flip: s.flip === true,
    imageShape: pick(s.imageShape, ["", "landscape", "square", "portrait"] as const, DEFAULT_STYLE.imageShape),
  };
}

/** Any input to a valid section, or null when its type is unknown. */
export function cleanSection(input: unknown, fallbackId: string): Section | null {
  if (!input || typeof input !== "object") return null;
  const raw = input as Partial<Section>;
  if (!SECTION_TYPES.includes(raw.type as SectionType)) return null;
  const type = raw.type as SectionType;
  const def = SECTIONS[type];
  const variant = def.variants.some((v) => v.value === raw.variant) ? (raw.variant as string) : def.variants[0].value;
  const given = (raw.props && typeof raw.props === "object" ? raw.props : {}) as Record<string, unknown>;
  const props: Record<string, unknown> = {};
  for (const field of def.fields) {
    const value = cleanField(field, given[field.key]);
    props[field.key] = value === undefined ? def.defaults[field.key] : value;
  }
  const id = typeof raw.id === "string" && /^[a-z0-9-]{1,40}$/i.test(raw.id) ? raw.id : fallbackId;
  return { id, type, variant, hidden: raw.hidden === true || undefined, props, style: cleanStyle(raw.style) };
}

let counter = 0;
/** A short id for a new section. */
export function newSectionId(type: SectionType): string {
  counter = (counter + 1) % 1000;
  return `${type}-${Date.now().toString(36)}${counter.toString(36)}`;
}

export function newSection(type: SectionType, variant?: string, props: Record<string, unknown> = {}, style: Partial<SectionStyle> = {}): Section {
  const def = SECTIONS[type];
  return cleanSection({ id: newSectionId(type), type, variant: variant ?? def.variants[0].value, props: { ...def.defaults, ...props }, style: { ...DEFAULT_STYLE, ...style } }, newSectionId(type))!;
}
