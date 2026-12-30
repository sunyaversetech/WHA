"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAskWha } from "@/components/Site2026/ask/use-ask-wha";
import { SOCIAL_PROFILES, SUPPORT_EMAIL } from "@/lib/seo";

// The 2026 footer: deep-navy band with the brand line, three link columns
// and the giant outlined wordmark. Same routes as before, plus the new
// For businesses page.

const DISCOVER = [
  { href: "/", label: "What’s On" },
  { href: "/events", label: "Events" },
  { href: "/search?tab=services", label: "Services" },
  { href: "/deals", label: "Deals" },
  { href: "/blog", label: "Stories" },
];

const BUSINESS = [
  { href: "/for-businesses", label: "List your business" },
  { href: "/auth/business/signup", label: "Add your business" },
  { href: "/auth/business/login", label: "Business login" },
];

const LEGAL = [
  { href: "/about", label: "About WHA" },
  { href: "/privacy-policy", label: "Privacy Policy" },
  { href: "/terms-and-conditions", label: "Terms and Conditions" },
  { href: "/terms-of-service", label: "Terms of Service" },
];

// Same two profiles the Organization schema declares (lib/seo.ts).
const SOCIAL = [
  { href: SOCIAL_PROFILES[0], label: "Instagram" },
  { href: SOCIAL_PROFILES[1], label: "Facebook" },
];

const heading = "font-label text-[11px] font-semibold uppercase tracking-[2px] text-white";
const link = "text-[#C9D6EE] hover:text-white hover:underline";

export default function Footer() {
  const pathname = usePathname();
  const openAsk = useAskWha((s) => s.openAsk);

  // Dashboard/auth/super-admin have their own fixed-height app shells —
  // a trailing footer there would sit under the fold or break the layout.
  if (
    pathname.startsWith("/dashboard") ||
    pathname.startsWith("/auth") ||
    pathname.startsWith("/business/new") ||
    pathname.startsWith("/embed/") ||
    pathname.startsWith("/pos/") ||
    pathname.startsWith("/site/") ||
    pathname.startsWith("/super-admin")
  )
    return null;

  return (
    // md:pb-24 lg:pb-8 — between 768 and 1023px the mobile bottom nav is
    // still showing, so leave room for it under the last line.
    <footer data-wha-chrome className="mt-[120px] overflow-hidden bg-[#031327] pb-8 pt-[72px] text-[#C9D6EE] md:pb-24 lg:pb-8">
      <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-12 px-[clamp(20px,4vw,56px)]">
        <div className="grid grid-cols-1 gap-8 text-sm sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1fr]">
          <div className="flex flex-col gap-3">
            <span className="font-display text-[22px] font-extrabold text-white">
              What’s Happening Australia
            </span>
            <p className="m-0 max-w-[320px] leading-relaxed">
              Find what’s on and book local people you’ll love, across Australia.
            </p>
            <a href={`mailto:${SUPPORT_EMAIL}`} className={`self-start ${link}`}>
              {SUPPORT_EMAIL}
            </a>
            <div className="flex gap-4">
              {SOCIAL.map((s) => (
                <a key={s.href} href={s.href} target="_blank" rel="noopener noreferrer" className={link}>
                  {s.label}
                </a>
              ))}
            </div>
          </div>
          <nav aria-label="Discover" className="flex flex-col gap-2.5">
            <span className={heading}>Discover</span>
            {DISCOVER.map((l) => (
              <Link key={l.href} href={l.href} className={link}>
                {l.label}
              </Link>
            ))}
            <button
              type="button"
              onClick={() => openAsk()}
              className={`self-start border-0 bg-transparent p-0 text-left ${link}`}>
              Ask WHA
            </button>
          </nav>
          <nav aria-label="Business" className="flex flex-col gap-2.5">
            <span className={heading}>Business</span>
            {BUSINESS.map((l) => (
              <Link key={l.href} href={l.href} className={link}>
                {l.label}
              </Link>
            ))}
          </nav>
          <nav aria-label="Legal" className="flex flex-col gap-2.5">
            <span className={heading}>Help &amp; legal</span>
            {LEGAL.map((l) => (
              <Link key={l.href} href={l.href} className={link}>
                {l.label}
              </Link>
            ))}
          </nav>
        </div>
        <div
          aria-hidden="true"
          className="s26-outline s26-big whitespace-nowrap font-display text-[clamp(56px,13vw,210px)] font-extrabold leading-[0.85] tracking-[-0.05em]">
          What’s Happening
        </div>
        <p className="m-0 text-[13px] text-[#7F93B3]">
          &copy; {new Date().getFullYear()}{" "}
          <a
            href="https://sunyaverse.com.au"
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-[#9DB0CC] hover:text-white hover:underline">
            Sunyaverse
          </a>
          . All rights reserved.
        </p>
      </div>
    </footer>
  );
}
