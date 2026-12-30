import Link from "next/link";
import { buildMetadata } from "@/lib/seo";
import JsonLd from "@/components/SEO/JsonLd";
import { ArrowRight } from "@/components/Site2026/icons";
import { CONTAINER, UNDER_HEADER } from "@/components/Site2026/layout";

export const metadata = buildMetadata({
  title: "List your business on What's Happening Australia | Pricing & features",
  description:
    "Take bookings, sell tickets and get found by locals on What's Happening Australia. A 5% platform fee per paid booking or ticket, with payouts every Monday.",
  path: "/for-businesses",
});

// The design's "For businesses" page. Only real WHA facts: a 5% platform
// fee per paid booking or ticket, payouts every Monday, and what ticket
// buyers pay at checkout (A$2 per ticket + a 2.5% card fee). The design's
// three plan tiers and the paid "featured spot" don't exist, so they're
// left out.

const FEATURES = [
  {
    t: "Bookings and a calendar",
    d: "Customers book your services online. See every booking in your calendar, by team member.",
  },
  {
    t: "Paid before they arrive",
    d: "Customers pay by card when they book or buy. Payouts go out every Monday.",
  },
  {
    t: "Be found by locals",
    d: "Show up in Explore and Ask WHA when people search for what you do.",
  },
  {
    t: "Tickets without the fuss",
    d: "Ticket types and capacity for your events, and scan tickets at the door.",
  },
  {
    t: "Deals that bring people in",
    d: "Post a deal for your business and see how many people redeem it.",
  },
  {
    t: "Reports that make sense",
    d: "Your sales and bookings at a glance, in your business dashboard.",
  },
];

const PRICING = [
  {
    name: "Platform fee",
    price: "5%",
    sub: "of each paid booking or ticket",
    points: ["On bookings paid through WHA", "On tickets sold through WHA"],
  },
  {
    name: "Payouts",
    price: "Mondays",
    sub: "every week",
    points: ["Paid out through Stripe", "Straight to the bank account you connect"],
  },
  {
    name: "Ticket buyers pay",
    price: "A$2",
    sub: "per ticket, plus a 2.5% card fee",
    points: ["Added at checkout, on top of your ticket price", "Shown to the buyer before they pay"],
  },
];

const FAQS = [
  {
    q: "How much does WHA cost?",
    a: "WHA takes a 5% platform fee on each paid booking or ticket sold through WHA.",
  },
  {
    q: "When do I get paid?",
    a: "Payouts go out every Monday, through Stripe, to the bank account you connect.",
  },
  {
    q: "What do ticket buyers pay?",
    a: "Buyers pay your ticket price plus a A$2 booking fee per ticket and a 2.5% card fee. Both are shown at checkout before they pay.",
  },
  {
    q: "How do I get started?",
    a: "Create a free WHA account, then add your business from it: its details, opening hours and photos. We review each new business, and once it is approved you can take bookings and sell tickets. The free plan includes up to two businesses per account.",
  },
];

const FAQ_JSON_LD = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: FAQS.map((f) => ({
    "@type": "Question",
    name: f.q,
    acceptedAnswer: { "@type": "Answer", text: f.a },
  })),
};

const eyebrow = "font-label text-xs font-semibold uppercase tracking-[2px]";
const h2 = "m-0 font-display text-[clamp(34px,4vw,56px)] font-extrabold leading-none tracking-[-0.03em]";

export default function ForBusinessesPage() {
  return (
    <main className="s26-pg bg-wha-page text-wha-navy">
      <JsonLd data={FAQ_JSON_LD} />

      <section
        aria-labelledby="fb-title"
        className={`relative overflow-hidden bg-wha-navy pb-[110px] pt-[130px] text-white md:pt-[160px] ${UNDER_HEADER}`}>
        <span
          aria-hidden="true"
          className="s26-orb absolute -right-[200px] -top-[260px] h-[700px] w-[700px] rounded-full bg-[radial-gradient(circle,rgba(55,113,219,0.55),rgba(55,113,219,0)_68%)]"
        />
        <span
          aria-hidden="true"
          className="absolute inset-0 bg-[radial-gradient(rgba(255,255,255,0.07)_1px,transparent_1px)] [background-size:22px_22px]"
        />
        <div className={`${CONTAINER} relative flex flex-col gap-[26px]`}>
          <span className={`s26-word ${eyebrow} text-[#9DB6E3]`}>WHA for business</span>
          <h1
            id="fb-title"
            className="s26-big m-0 max-w-[1100px] font-display text-[46px] font-extrabold leading-[48px] tracking-[-0.045em] sm:text-[64px] sm:leading-[64px] lg:text-[104px] lg:leading-[0.95]">
            <span className="s26-word">Get</span> <span className="s26-word s26-w2">found.</span>{" "}
            <span className="s26-word s26-w3">Get</span> <span className="s26-word s26-w3">booked.</span>
            <br />
            <span className="s26-word s26-w4 s26-outline">Get paid.</span>
          </h1>
          <p className="s26-word s26-w5 m-0 max-w-[600px] text-[17px] leading-[1.55] text-[#C9D6EE] md:text-[19px]">
            The simple way for Australian businesses to take bookings, sell tickets and be found by locals.
          </p>
          <div className="s26-word s26-w5 flex flex-wrap gap-3">
            <Link
              href="/auth/business/signup"
              className="s26-lift inline-flex h-14 items-center gap-2.5 rounded-full bg-white px-7 font-bold text-wha-navy hover:text-wha-navy">
              List your business <ArrowRight />
            </Link>
            <a
              href="#pricing"
              className="s26-lift inline-flex h-14 items-center rounded-full border-[1.5px] border-white/40 px-7 font-bold text-white hover:text-white">
              See pricing
            </a>
          </div>
          <p className="m-0 text-sm text-[#C9D6EE]">
            Already on WHA?{" "}
            <Link href="/auth/business/login" className="font-bold text-white underline underline-offset-2 hover:text-white">
              Log in to your dashboard
            </Link>
          </p>
        </div>
      </section>

      <section aria-labelledby="fb-features" className={`${CONTAINER} flex flex-col gap-10 pt-[110px]`}>
        <div className="s26-rv flex flex-col gap-3">
          <span className={`${eyebrow} text-wha-blue-dark`}>Everything included</span>
          <h2 id="fb-features" className={h2}>
            One app for the whole business.
          </h2>
        </div>
        <ul className="s26-rvs m-0 grid list-none grid-cols-1 gap-5 p-0 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((f, i) => (
            <li
              key={f.t}
              className="s26-card flex min-h-[220px] flex-col gap-3.5 rounded-[28px] border border-[#E8EDF5] bg-white p-8">
              <span aria-hidden="true" className="font-label text-[13px] text-wha-blue">
                {String(i + 1).padStart(2, "0")}
              </span>
              <h3 className="m-0 font-display text-[26px] font-extrabold leading-[1.1] tracking-[-0.02em]">{f.t}</h3>
              <p className="m-0 text-[15px] leading-relaxed text-wha-ink-2">{f.d}</p>
            </li>
          ))}
        </ul>
      </section>

      <section id="pricing" aria-labelledby="fb-pricing" className={`${CONTAINER} flex scroll-mt-28 flex-col gap-10 pt-[110px]`}>
        <div className="s26-rv flex flex-col gap-3">
          <span className={`${eyebrow} text-wha-blue-dark`}>Pricing</span>
          <h2 id="fb-pricing" className={h2}>
            One simple fee.
          </h2>
        </div>
        <ul className="s26-rvs m-0 grid list-none grid-cols-1 items-stretch gap-5 p-0 md:grid-cols-3">
          {PRICING.map((p, i) => (
            <li
              key={p.name}
              className={`s26-plan flex flex-col gap-4 rounded-[30px] border p-8 ${
                i === 0 ? "border-wha-navy bg-wha-navy text-white" : "border-[#E8EDF5] bg-white"
              }`}>
              <h3 className={`m-0 font-label text-[11px] font-semibold uppercase tracking-[2px] ${i === 0 ? "text-[#9DB6E3]" : "text-wha-blue-dark"}`}>
                {p.name}
              </h3>
              <span className="font-display text-[56px] font-extrabold leading-none tracking-[-0.03em]">{p.price}</span>
              <span className={`text-sm ${i === 0 ? "text-[#C9D6EE]" : "text-wha-muted"}`}>{p.sub}</span>
              <ul className="m-0 mt-1.5 flex flex-1 list-none flex-col gap-2.5 p-0">
                {p.points.map((pt) => (
                  <li key={pt} className="flex gap-2.5 text-[15px]">
                    <span aria-hidden="true" className={i === 0 ? "text-wha-blue-soft" : "text-wha-blue"}>
                      ✓
                    </span>
                    {pt}
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
        <div className="s26-rv">
          <Link
            href="/auth/business/signup"
            className="s26-lift inline-flex h-[52px] items-center justify-center gap-2.5 rounded-full bg-wha-navy px-[26px] text-[15px] font-bold text-white hover:text-white">
            Get started <ArrowRight />
          </Link>
        </div>
      </section>

      <section aria-labelledby="fb-faq" className="mx-auto flex w-full max-w-[980px] flex-col gap-7 px-[clamp(20px,4vw,56px)] pt-[110px]">
        <div className="s26-rv flex flex-col gap-3">
          <span className={`${eyebrow} text-wha-blue-dark`}>Questions</span>
          <h2 id="fb-faq" className={h2}>
            Good to know.
          </h2>
        </div>
        <div className="s26-rvs flex flex-col">
          {FAQS.map((f, i) => (
            <details key={f.q} open={i === 0} className="group border-b border-[#DCE3EE]">
              <summary className="flex cursor-pointer list-none items-center gap-4 py-6 text-left [&::-webkit-details-marker]:hidden">
                <h3 className="m-0 flex-1 font-display text-[19px] font-bold md:text-[22px]">{f.q}</h3>
                <span
                  aria-hidden="true"
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-wha-navy text-white">
                  {/* Drawn, not typed: a + or − glyph sits off-centre
                      because of the font's line height. */}
                  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                    <path d="M3 8h10" />
                    <path d="M8 3v10" className="group-open:hidden" />
                  </svg>
                </span>
              </summary>
              <p className="m-0 mb-6 max-w-[760px] text-base leading-[1.7] text-wha-ink-2">{f.a}</p>
            </details>
          ))}
        </div>
      </section>
    </main>
  );
}
