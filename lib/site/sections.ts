// Business websites: the sections a page is built from, the layouts each one
// offers, and the fields a business can edit. The editor builds its panels
// from these definitions and the server cleans every saved page against
// them, so adding a field here is enough for both. No server imports.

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
  /** Question/answer pairs (FAQ). */
  | { key: string; label: string; kind: "qa"; max: number };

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
  background: "page" | "alt" | "accent" | "inverse";
  padding: "compact" | "normal" | "spacious";
  align: "left" | "center";
  /** Heading size relative to the theme, 0.8–1.4. */
  titleScale: number;
};

export const DEFAULT_STYLE: SectionStyle = { background: "page", padding: "normal", align: "left", titleScale: 1 };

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
    ],
    fields: [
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
      images: ["split", "full", "carousel", "video"],
      video: ["video"],
      overlay: ["full", "carousel", "video"],
      height: ["full", "carousel", "video", "centered"],
    },
    defaults: {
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
    fields: [title("Book online"), intro],
    defaults: { title: "Book online", intro: "" },
  },
  services: {
    label: "Services",
    description: "Your services and prices, kept up to date from your WHA catalog.",
    variants: [
      { value: "cards", label: "Cards" },
      { value: "list", label: "List" },
      { value: "menu", label: "Menu" },
    ],
    fields: [
      title("Services"),
      intro,
      { key: "showPrices", label: "Show prices", kind: "toggle" },
      { key: "showDuration", label: "Show how long each takes", kind: "toggle" },
      { key: "showBook", label: "Show a book button on each", kind: "toggle" },
    ],
    defaults: { title: "Services", intro: "", showPrices: true, showDuration: true, showBook: true },
  },
  about: {
    label: "About",
    description: "Your story in your own words.",
    variants: [
      { value: "text", label: "Text" },
      { value: "imageLeft", label: "Image on the left" },
      { value: "imageRight", label: "Image on the right" },
    ],
    fields: [
      title("About us"),
      { key: "body", label: "Text", kind: "textarea", max: 1500, placeholder: "Leave empty to use the About text from your profile." },
      { key: "image", label: "Image", kind: "images", max: 1 },
    ],
    onlyFor: { image: ["imageLeft", "imageRight"] },
    defaults: { title: "About us", body: "", image: [] },
  },
  gallery: {
    label: "Gallery",
    description: "Photos of your place, your work or your products.",
    variants: [
      { value: "grid", label: "Grid" },
      { value: "masonry", label: "Mosaic" },
      { value: "carousel", label: "Carousel" },
    ],
    fields: [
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
    defaults: { title: "Gallery", images: [], columns: "3" },
  },
  hours: {
    label: "Opening hours",
    description: "Your opening hours from WHA.",
    variants: [
      { value: "table", label: "Table" },
      { value: "compact", label: "Compact" },
    ],
    fields: [title("Opening hours"), { key: "note", label: "Note", kind: "text", max: 160, placeholder: "Public holidays: by appointment" }],
    defaults: { title: "Opening hours", note: "" },
  },
  reviews: {
    label: "Reviews",
    description: "What customers said about you on WHA.",
    variants: [
      { value: "cards", label: "Cards" },
      { value: "carousel", label: "Carousel" },
      { value: "quote", label: "One big quote" },
    ],
    fields: [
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
    defaults: { title: "What customers say", max: 6, minRating: "4" },
  },
  team: {
    label: "Team",
    description: "The people customers will meet, from your WHA team list.",
    variants: [
      { value: "grid", label: "Grid" },
      { value: "list", label: "List" },
    ],
    fields: [title("Meet the team"), intro],
    defaults: { title: "Meet the team", intro: "" },
  },
  faq: {
    label: "Questions",
    description: "Answers to what customers often ask.",
    variants: [
      { value: "accordion", label: "Open and close" },
      { value: "list", label: "All open" },
    ],
    fields: [title("Questions"), { key: "items", label: "Questions and answers", kind: "qa", max: 12 }],
    defaults: { title: "Questions", items: [] },
  },
  cta: {
    label: "Call to action",
    description: "A bold strip that asks visitors to do one thing.",
    variants: [
      { value: "banner", label: "Banner" },
      { value: "split", label: "With an image" },
    ],
    fields: [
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
    onlyFor: { image: ["split"] },
    defaults: { title: "Ready when you are", body: "", buttonLabel: "Book now", action: "book", link: "", image: [] },
  },
  text: {
    label: "Text block",
    description: "Any extra words: policies, a story, a special offer.",
    variants: [
      { value: "plain", label: "One column" },
      { value: "columns", label: "Two columns" },
    ],
    fields: [title(""), { key: "body", label: "Text", kind: "textarea", max: 3000 }],
    defaults: { title: "", body: "" },
  },
  contact: {
    label: "Contact and location",
    description: "How to reach you and where to find you.",
    variants: [
      { value: "split", label: "Details and map link" },
      { value: "centered", label: "Centred" },
    ],
    fields: [
      title("Find us"),
      intro,
      { key: "showAddress", label: "Show address", kind: "toggle" },
      { key: "showPhone", label: "Show phone", kind: "toggle" },
      { key: "showEmail", label: "Show email", kind: "toggle" },
      { key: "showSocial", label: "Show Instagram", kind: "toggle" },
    ],
    defaults: { title: "Find us", intro: "", showAddress: true, showPhone: true, showEmail: true, showSocial: true },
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
    background: pick(s.background, ["page", "alt", "accent", "inverse"] as const, DEFAULT_STYLE.background),
    padding: pick(s.padding, ["compact", "normal", "spacious"] as const, DEFAULT_STYLE.padding),
    align: pick(s.align, ["left", "center"] as const, DEFAULT_STYLE.align),
    titleScale: Math.round(Math.min(1.4, Math.max(0.8, scale)) * 100) / 100,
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
