"use client";

import { Suspense, useEffect } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

import SiteHeader from "@/components/Site2026/header/SiteHeader";
import AskWhaDrawer from "@/components/Site2026/ask/AskWhaDrawer";

// Runs the "remembered city" redirect — the only reason this file used to
// call useSearchParams() at Navbar's top level, which forced the WHOLE
// component — including the always-visible SearchHeader below, which
// doesn't read search params at all — behind a Suspense fallback during
// static rendering (confirmed: the statically-generated HTML for "/" had
// no nav, no links, nothing, until this was isolated). Renders nothing, so
// its own Suspense boundary never has anything visible to fall back to.
function CityRedirectEffect() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const currentCity = searchParams.get("city");

  useEffect(() => {
    const savedCity = localStorage.getItem("preferredCity");
    if (savedCity && !currentCity) {
      const params = new URLSearchParams(searchParams.toString());
      params.set("city", savedCity);
      router.push(`${pathname}?${params.toString()}`, { scroll: false });
    }
  }, [currentCity, pathname, router, searchParams]);

  return null;
}

export default function Navbar() {
  const pathname = usePathname();

  const path = pathname.split("?")[0];
  const isDashboard = path.startsWith("/dashboard");

  return (
    <>
      <Suspense fallback={null}>
        <CityRedirectEffect />
      </Suspense>
      {/* One header — the 2026 floating top bar — on every non-dashboard
         page and every screen size. It doesn't read search params at its
         top level (the parts that do have their own Suspense boundaries),
         so its links are always in the server-rendered HTML. */}
      {!isDashboard && <SiteHeader />}
      {/* Ask WHA reads ?city= to know where to look. */}
      <Suspense fallback={null}>
        <AskWhaDrawer />
      </Suspense>
    </>
  );
}
