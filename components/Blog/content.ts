import { SITE_URL } from "@/lib/seo";
import { readingTimeFromHtml } from "./reading-time";

// Server-side helpers that turn a post's Tiptap HTML into what the story
// page needs: heading anchors for the table of contents, the FAQ section
// as structured Q&A (for FAQPage JSON-LD), and a word count.
//
// Tiptap's StarterKit drops unknown attributes (including `id`) when a post
// is edited, so anchors can't live in the stored HTML — they're added here
// at render time instead, derived from the heading text, so they're stable
// for as long as the heading wording is.

export type TocItem = { id: string; text: string };
export type FaqPair = { question: string; answer: string };

const ENTITIES: Record<string, string> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#39;": "'",
  "&apos;": "'",
  "&nbsp;": " ",
  "&rsquo;": "’",
  "&lsquo;": "‘",
  "&rdquo;": "”",
  "&ldquo;": "“",
  "&ndash;": "–",
  "&mdash;": "—",
  "&hellip;": "…",
};

export function decodeEntities(text: string): string {
  return text
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&[a-z]+;/gi, (m) => ENTITIES[m.toLowerCase()] ?? m);
}

export function htmlToText(html: string): string {
  return decodeEntities(html.replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();
}

function slugifyHeading(text: string): string {
  return (
    text
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[’']/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 64)
      .replace(/-+$/g, "") || "section"
  );
}

const FAQ_HEADING = /\b(faqs?|frequently asked questions?)\b/i;

// Tags Google accepts inside an FAQPage Answer's text.
const ALLOWED_ANSWER_TAGS = new Set(["p", "a", "ul", "ol", "li", "b", "strong", "i", "em", "br"]);

function cleanAnswerHtml(html: string): string {
  return html
    .replace(/<\/?([a-z0-9]+)([^>]*)>/gi, (tag, name: string, attrs: string) => {
      const lower = name.toLowerCase();
      if (!ALLOWED_ANSWER_TAGS.has(lower)) return "";
      if (tag.startsWith("</")) return `</${lower}>`;
      if (lower === "a") {
        const href = attrs.match(/href\s*=\s*"([^"]*)"/i)?.[1];
        if (!href) return "<a>";
        const abs = href.startsWith("/") ? `${SITE_URL}${href}` : href;
        return `<a href="${abs}">`;
      }
      return `<${lower}>`;
    })
    .replace(/\s+/g, " ")
    .trim();
}

export function prepareBlogContent(rawHtml: string) {
  const html = rawHtml || "";
  const used = new Map<string, number>();
  const toc: TocItem[] = [];
  const faq: FaqPair[] = [];

  // Pass 1: give every h2/h3 a unique id, collect h2s for the TOC.
  const withIds = html.replace(
    /<h([23])([^>]*)>([\s\S]*?)<\/h\1>/gi,
    (_match, level: string, attrs: string, inner: string) => {
      const text = htmlToText(inner);
      const existing = attrs.match(/\sid\s*=\s*"([^"]+)"/i)?.[1];
      let id = existing || slugifyHeading(text);
      if (!existing) {
        const n = used.get(id) ?? 0;
        used.set(id, n + 1);
        if (n > 0) id = `${id}-${n + 1}`;
      }
      if (level === "2" && text) toc.push({ id, text });
      const cleanAttrs = existing ? attrs : `${attrs} id="${id}"`;
      return `<h${level}${cleanAttrs}>${inner}</h${level}>`;
    },
  );

  // Pass 2: the FAQ section is the h2 whose text says FAQ / Frequently
  // asked questions; each h3 under it is a question, and everything up to
  // the next h3/h2 is its answer.
  const faqHeading = toc.find((t) => FAQ_HEADING.test(t.text));
  if (faqHeading) {
    const start = withIds.indexOf(`id="${faqHeading.id}"`);
    const afterHeading = withIds.indexOf("</h2>", start) + 5;
    const nextH2 = withIds.slice(afterHeading).search(/<h2[\s>]/i);
    const section =
      nextH2 === -1 ? withIds.slice(afterHeading) : withIds.slice(afterHeading, afterHeading + nextH2);
    const parts = section.split(/(?=<h3[\s>])/i);
    for (const part of parts) {
      const m = part.match(/^<h3[^>]*>([\s\S]*?)<\/h3>([\s\S]*)$/i);
      if (!m) continue;
      const question = htmlToText(m[1]);
      const answer = cleanAnswerHtml(m[2]);
      if (question && htmlToText(answer)) faq.push({ question, answer });
    }
  }

  const text = htmlToText(html);
  const wordCount = text ? text.split(/\s+/).length : 0;

  return {
    html: withIds,
    toc,
    faq,
    wordCount,
    readingMinutes: readingTimeFromHtml(html),
  };
}

export function formatBlogDate(value?: string | Date | null, month: "short" | "long" = "short") {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("en-AU", {
    day: "numeric",
    month,
    year: "numeric",
    timeZone: "Australia/Sydney",
  }).format(d);
}

export function toIsoDate(value?: string | Date | null): string | undefined {
  if (!value) return undefined;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
}

export function initialsOf(name?: string | null): string {
  const parts = (name || "WHA").trim().split(/\s+/).filter(Boolean);
  return (parts.length > 1 ? parts[0][0] + parts[parts.length - 1][0] : parts[0].slice(0, 2)).toUpperCase();
}

// Hosts next.config.ts lets next/image optimise. Same-site absolute URLs
// (e.g. a seeded cover of https://whaustralia.com/og-image.png) are served
// as local files instead; anything else is shown unoptimised rather than
// crashing the page on an unconfigured host.
const OPTIMISABLE_HOSTS = [
  "lh3.googleusercontent.com",
  "wha-sunya-my-uploads.s3.ap-southeast-2.amazonaws.com",
  "images.pexels.com",
];

export function blogImage(src?: string | null): { src: string; unoptimized: boolean } {
  if (!src) return { src: "/og-image.png", unoptimized: false };
  if (src.startsWith("/")) return { src, unoptimized: false };
  if (src.startsWith(SITE_URL)) return { src: src.slice(SITE_URL.length) || "/", unoptimized: false };
  try {
    const host = new URL(src).hostname;
    return { src, unoptimized: !OPTIMISABLE_HOSTS.includes(host) };
  } catch {
    return { src: "/og-image.png", unoptimized: false };
  }
}

export function absoluteImageUrl(src?: string | null): string {
  if (!src) return `${SITE_URL}/og-image.png`;
  return src.startsWith("/") ? `${SITE_URL}${src}` : src;
}
