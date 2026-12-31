"use client";
import { Suspense } from "react";
import { usePathname } from "next/navigation";
import Navbar from "./Navabr";
import DashboardNavbar from "@/components/Dashboard/DashboardNavbar";
import SiteBanner from "@/components/Site2026/SiteBanner";

const NavbarProvider = () => {
  const pathname = usePathname();
  // The sign-in pages and the full-screen add-a-business form have their own top bar.
  // The booking widget (/embed) is shown inside other websites, and business
  // websites (/site) have their own header: no WHA chrome. On a business's own
  // domain the path is "/", so app/site/[slug]/layout.tsx also hides
  // [data-wha-chrome] with CSS.
  if (
    pathname.startsWith("/auth") ||
    pathname.startsWith("/business/new") ||
    pathname.startsWith("/embed/") ||
    pathname.startsWith("/pos/") ||
    pathname.startsWith("/site/")
  )
    return null;

  return (
    <div data-wha-chrome className="contents">
      {pathname.startsWith("/dashboard") ||
      pathname.startsWith("/super-admin") ? (
        <DashboardNavbar />
      ) : (
        // Navbar reads useSearchParams() (for ?city=) - Next.js requires a
        // Suspense boundary around any client component that does, so a
        // statically-prerenderable route (like the built-in /_not-found)
        // doesn't fail the build over it.
        <>
          <Suspense fallback={null}>
            <Navbar />
          </Suspense>
          {/* The admin's website banner; public pages only, nothing when unset. */}
          <SiteBanner />
        </>
      )}
    </div>
  );
};

export default NavbarProvider;
