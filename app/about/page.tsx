import Link from "next/link";
import JsonLd from "@/components/SEO/JsonLd";
import {
  absoluteUrl,
  breadcrumbJsonLd,
  buildMetadata,
  organizationRef,
  SITE_NAME,
  SOCIAL_PROFILES,
  SUPPORT_EMAIL,
} from "@/lib/seo";

export const metadata = buildMetadata({
  title: `About WHA and How to Contact Us | ${SITE_NAME}`,
  description:
    "What's Happening Australia (WHA) lists events, bookable local businesses and deals across Australia. What WHA does, what it costs, and how to contact us.",
  path: "/about",
});

// Every statement here matches the FAQ copy in components/SEO/faq-content.ts
// (fees, payouts, what the site lists). If those change, change this too.
const ABOUT_JSON_LD = {
  "@context": "https://schema.org",
  "@type": "AboutPage",
  "@id": `${absoluteUrl("/about")}#about`,
  url: absoluteUrl("/about"),
  name: `About ${SITE_NAME}`,
  inLanguage: "en-AU",
  about: organizationRef,
  mainEntity: organizationRef,
};

const body =
  "[&_h2]:mt-10 [&_h2]:mb-3 [&_h2]:font-display [&_h2]:text-2xl [&_h2]:font-bold [&_h2]:text-wha-navy " +
  "[&_p]:mb-4 [&_p]:text-[16px] [&_p]:leading-relaxed [&_p]:text-[#3f4a5a] " +
  "[&_ul]:mb-4 [&_ul]:list-disc [&_ul]:space-y-2 [&_ul]:pl-6 [&_ul]:text-[16px] [&_ul]:text-[#3f4a5a] " +
  "[&_a]:text-[#3771db] [&_a]:underline [&_a]:underline-offset-2";

export default function AboutPage() {
  return (
    <main className="min-h-screen bg-white">
      <JsonLd data={breadcrumbJsonLd([{ name: "About", path: "/about" }])} />
      <JsonLd data={ABOUT_JSON_LD} />
      <div className={`mx-auto max-w-3xl px-6 py-16 md:py-20 ${body}`}>
        <h1 className="mb-6 font-display text-4xl font-extrabold tracking-tight text-wha-navy md:text-5xl">
          About What’s Happening Australia
        </h1>
        <p>
          What’s Happening Australia (WHA) is a website for finding things to do and booking local people in
          Australia. It lists upcoming events with tickets, local businesses and services you can book online,
          and deals from local businesses.
        </p>

        <h2>What you can do on WHA</h2>
        <ul>
          <li>
            Browse <Link href="/events">events</Link> by city and date, and buy tickets.
          </li>
          <li>
            <Link href="/search?tab=services">Book a local business</Link>: open its page, choose a service and
            a time, and book.
          </li>
          <li>
            Check <Link href="/deals">deals</Link> for current offers from local businesses.
          </li>
        </ul>

        <h2>What it costs</h2>
        <p>
          Browsing and searching WHA is free. When you buy event tickets on WHA there is a booking fee of A$2
          per ticket plus a 2.5% card fee, shown before you pay.
        </p>

        <h2>For businesses and event organisers</h2>
        <p>
          Businesses can list services, take bookings and sell tickets. WHA charges a 5% fee per paid booking
          or ticket, and pays businesses out weekly, on Mondays. See{" "}
          <Link href="/for-businesses">WHA for businesses</Link>.
        </p>

        <h2 id="contact">Contact us</h2>
        <p>
          For help with a booking, a ticket or your account, email{" "}
          <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>.
        </p>
        <p>
          You can also find WHA on{" "}
          <a href={SOCIAL_PROFILES[0]} target="_blank" rel="noopener noreferrer">
            Instagram
          </a>{" "}
          and{" "}
          <a href={SOCIAL_PROFILES[1]} target="_blank" rel="noopener noreferrer">
            Facebook
          </a>
          .
        </p>
        <p>
          WHA is built and run by{" "}
          <a href="https://sunyaverse.com.au" target="_blank" rel="noopener noreferrer">
            Sunyaverse
          </a>
          .
        </p>
      </div>
    </main>
  );
}
