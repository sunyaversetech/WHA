import { type Metadata } from "next";
import { Suspense } from "react";
import NextTopLoader from "nextjs-toploader";

import { Bricolage_Grotesque, JetBrains_Mono, Plus_Jakarta_Sans } from "next/font/google";
import { SITE_URL, SITE_NAME } from "@/lib/seo";
import JsonLd from "@/components/SEO/JsonLd";
import "./globals.css";
import SessionWrapper from "@/components/Auth/SessionWrapper";
import ReactQueryContext from "@/lib/ReactQueryContext";
import { CityFilterProvider } from "@/contexts/city-filter-context";
import { Toaster } from "sonner";
import BottomNav from "@/components/ResuableComponents/BottomNavbar";
import Footer from "@/components/ResuableComponents/Footer";
import NavbarProvider from "@/components/ResuableComponents/NavbarProvider";
import { TooltipProvider } from "@/components/ui/tooltip";
import AuthModalLoader from "@/components/Auth/DialogLogin/AuthModalLoader";

// The 2026 design's type: Plus Jakarta Sans for text, Bricolage Grotesque for
// headings and display (`font-display`), JetBrains Mono for small labels,
// codes and figures (`font-label`). See the @theme block in globals.css.
const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-jakarta",
  display: "swap",
});
const bricolage = Bricolage_Grotesque({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-bricolage",
  display: "swap",
});
const jetbrains = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["500", "600"],
  variable: "--font-jetbrains",
  display: "swap",
});

// Deliberately just metadataBase + icons here. Every other field (title,
// description, alternates, openGraph, twitter) used to default to the
// homepage's here and get inherited by any page that didn't override it -
// and because a page-level openGraph/twitter replaces the parent's wholesale
// rather than merging, even pages that DID override their title/canonical
// kept shipping the homepage's og:title/og:url. Every static page now
// builds its own complete metadata via lib/seo.ts's buildMetadata().
export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  manifest: "/manifest.json",
  icons: {
    icon: [
      { url: "/favicon-32x32.png", sizes: "32x32", type: "image/png" },
      { url: "/favicon-16x16.png", sizes: "16x16", type: "image/png" },
    ],
    shortcut: "/favicon.ico",
    apple: "/apple-touch-icon.png",
  },
};

const ORGANIZATION_JSON_LD = {
  "@context": "https://schema.org",
  "@type": "Organization",
  name: SITE_NAME,
  url: SITE_URL,
  logo: `${SITE_URL}/wha/logo2.png`,
  sameAs: [
    "https://www.instagram.com/whatshappening_australia",
    "https://www.facebook.com/whatshappeningaustralia",
  ],
};

const WEBSITE_JSON_LD = {
  "@context": "https://schema.org",
  "@type": "WebSite",
  name: SITE_NAME,
  url: SITE_URL,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en-AU">
      <body
        data-ui="page-root"
        className={`${jakarta.variable} ${bricolage.variable} ${jetbrains.variable} ${jakarta.className} antialiased bg-background overflow-y-scroll overflow-x-hidden`}>
        <NextTopLoader color="var(--primary)" showSpinner={false} height={3} />
        <JsonLd data={ORGANIZATION_JSON_LD} />
        <JsonLd data={WEBSITE_JSON_LD} />
        <ReactQueryContext>
          <CityFilterProvider>
            <SessionWrapper>
              <NavbarProvider />
              <TooltipProvider>
                <div className="pb-16 md:pb-0">
                  {children}
                  <Footer />
                </div>
                <AuthModalLoader />
              </TooltipProvider>
              <Toaster />
              {/* BottomNav reads useSearchParams() (for ?city=) - same
                 Suspense requirement as Navbar, see NavbarProvider.tsx. */}
              <Suspense fallback={null}>
                <BottomNav />
              </Suspense>
            </SessionWrapper>
          </CityFilterProvider>
        </ReactQueryContext>
      </body>
    </html>
  );
}
