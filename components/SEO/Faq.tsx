import JsonLd from "@/components/SEO/JsonLd";
import { faqPageJsonLd } from "@/lib/seo";

export type FaqItem = {
  question: string;
  // Plain text, or simple inline HTML (<a>, <strong>, <em>, <br>). Kept to
  // what Google allows inside FAQPage answers, so the same string can be
  // rendered and put in the schema without the two drifting apart.
  answer: string;
};

// Server-rendered FAQ block with matching FAQPage JSON-LD.
//
// Answer engines (ChatGPT, Perplexity, Google AI Overviews, Claude) lift
// short, self-contained Q&A passages almost verbatim, so: phrase each
// question the way people actually ask it, answer it in the first
// sentence, and keep each answer under ~80 words. Every answer is in the
// HTML on first paint (native <details>, no JS needed) — content hidden
// behind client-side JS is easy for crawlers to miss.
//
// Only use it for questions WHA itself answers on that page — never mark
// up user-submitted Q&A (that's QAPage) or questions not visible on the
// page. Render at most one FAQ block (one FAQPage) per page.
export default function Faq({
  items,
  title = "Frequently asked questions",
  eyebrow = "FAQ",
  path,
  id = "faq",
  className = "",
}: {
  items: FaqItem[];
  title?: string;
  eyebrow?: string;
  // Canonical path of the page this FAQ sits on, e.g. "/for-businesses".
  path?: string;
  id?: string;
  className?: string;
}) {
  if (!items.length) return null;

  return (
    <section
      id={id}
      aria-labelledby={`${id}-title`}
      className={`mx-auto w-full max-w-3xl scroll-mt-28 ${className}`}>
      <JsonLd data={faqPageJsonLd(items, path)} />
      <p className="font-label text-xs font-semibold uppercase tracking-[2px] text-wha-blue-dark">
        {eyebrow}
      </p>
      <h2
        id={`${id}-title`}
        className="mt-3 font-display text-3xl font-extrabold leading-none tracking-tight text-wha-navy sm:text-5xl">
        {title}
      </h2>
      <div className="mt-8 divide-y divide-wha-line border-y border-wha-line">
        {items.map((item) => (
          <details key={item.question} className="group py-1">
            <summary className="flex cursor-pointer list-none items-center gap-4 py-5 text-left font-display text-lg font-bold text-wha-navy marker:hidden sm:text-xl [&::-webkit-details-marker]:hidden">
              <span className="flex-1">{item.question}</span>
              <span
                aria-hidden="true"
                className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full border border-wha-line text-wha-navy transition-transform duration-300 group-open:rotate-45">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
                  <path d="M12 5v14M5 12h14" />
                </svg>
              </span>
            </summary>
            <div
              className="pb-6 pr-12 text-base leading-relaxed text-wha-ink-2 [&_a]:font-semibold [&_a]:text-wha-blue-dark [&_a]:underline [&_a]:underline-offset-2"
              dangerouslySetInnerHTML={{ __html: item.answer }}
            />
          </details>
        ))}
      </div>
    </section>
  );
}
