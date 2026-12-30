import Link from "next/link";
import JsonLd from "@/components/SEO/JsonLd";
import ContactForm from "@/components/Support/ContactForm";
import MyRequests from "@/components/Support/MyRequests";
import { absoluteUrl, breadcrumbJsonLd, buildMetadata, organizationRef, SITE_NAME, SUPPORT_EMAIL } from "@/lib/seo";

export const metadata = buildMetadata({
  title: `Help and Support | ${SITE_NAME}`,
  description:
    "Contact What's Happening Australia (WHA) about a booking, tickets, a payment, your account or your business listing, and follow the requests you've sent.",
  path: "/support",
});

const CONTACT_JSON_LD = {
  "@context": "https://schema.org",
  "@type": "ContactPage",
  "@id": `${absoluteUrl("/support")}#contact`,
  url: absoluteUrl("/support"),
  name: `Help and Support | ${SITE_NAME}`,
  inLanguage: "en-AU",
  about: organizationRef,
  mainEntity: organizationRef,
};

const h2 = "m-0 font-display text-2xl font-bold text-wha-navy";
const lead = "m-0 text-[16px] leading-relaxed text-[#3f4a5a]";
const link = "text-[#3771db] underline underline-offset-2";

export default function SupportPage() {
  return (
    <main className="min-h-screen bg-white">
      <JsonLd data={breadcrumbJsonLd([{ name: "Help and support", path: "/support" }])} />
      <JsonLd data={CONTACT_JSON_LD} />
      <div className="mx-auto flex max-w-3xl flex-col gap-12 px-6 py-16 md:py-20">
        <header className="flex flex-col gap-4">
          <h1 className="m-0 font-display text-4xl font-extrabold tracking-tight text-wha-navy md:text-5xl">Help and support</h1>
          <p className={lead}>
            Send us a message about a booking, tickets, a payment, your account or your business listing. You get a ticket
            number straight away, and we reply by email.
          </p>
        </header>

        <section aria-labelledby="contact" className="flex scroll-mt-24 flex-col gap-5">
          <h2 id="contact" className={h2}>
            Contact us
          </h2>
          <ContactForm />
        </section>

        <section aria-labelledby="my-requests" className="flex scroll-mt-24 flex-col gap-5">
          <h2 id="my-requests" className={h2}>
            My requests
          </h2>
          <MyRequests />
        </section>

        <section aria-labelledby="other-ways" className="flex flex-col gap-4">
          <h2 id="other-ways" className={h2}>
            Other ways to get help
          </h2>
          <p className={lead}>
            You can also email{" "}
            <a href={`mailto:${SUPPORT_EMAIL}`} className={link}>
              {SUPPORT_EMAIL}
            </a>
            .
          </p>
          <p className={lead}>
            To change or cancel a booking, or to find your tickets, open{" "}
            <Link href="/bookings" className={link}>
              your bookings
            </Link>
            . For what WHA is and what it costs, see{" "}
            <Link href="/about" className={link}>
              About WHA
            </Link>
            .
          </p>
        </section>
      </div>
    </main>
  );
}
