"use client";
import { Suspense } from "react";
import { usePathname } from "next/navigation";
import Navbar from "./Navabr";
import DashboardNavbar from "@/components/Dashboard/DashboardNavbar";
import SiteBanner from "@/components/Site2026/SiteBanner";

const NavbarProvider = () => {
  const pathname = usePathname();
  // The sign-in pages and the full-screen add-a-business form have their own top bar.
  // The booking widget (/embed) is shown inside other websites: no site chrome.
  if (pathname.startsWith("/auth") || pathname.startsWith("/business/new") || pathname.startsWith("/embed/")) return null;

  return (
    <>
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
    </>
  );
};

export default NavbarProvider;
