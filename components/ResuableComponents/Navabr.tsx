"use client";

import { Suspense, useEffect } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

import SearchHeader from "./SearchHeader";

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
      {/* One header, same component, on every non-dashboard page — desktop
         only (>=1024px); each page's own mobile layout handles <1024px.
         Doesn't read search params, so it's deliberately outside every
         Suspense boundary above — it must never wait on one. */}
      {!isDashboard && (
        <div className="hidden lg:block">
          <SearchHeader />
        </div>
      )}
    </>
  );
}
