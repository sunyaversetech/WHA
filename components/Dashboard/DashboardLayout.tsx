"use client";
import React, { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import UserSidebar from "../ResuableComponents/User-Sidebar";
import BizShell from "./v2026/BizShell";

const PROTECTED_PATHS = [
  "/dashboard/bookings",
  "/dashboard/deals",
  "/dashboard/inventory",
  "/dashboard/settings",
  "/dashboard/complete-profile",
  "/dashboard/clients",
  "/dashboard/reviews",
  "/dashboard/reports",
  "/dashboard/payouts",
];

export default function DashboardLayoutContent({
  children,
}: {
  children: React.ReactNode;
}) {
  const { data: session } = useSession();
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    if (session?.user?.isblocked) router.push("/blocked");
    if (session?.user?.category === "user") {
      const blocked = PROTECTED_PATHS.some((p) => pathname.startsWith(p));
      if (blocked) router.push("/unauthorized");
    }
  }, [pathname, session, router]);

  const isBusiness = session?.user?.category === "business";

  // Business sessions: the 2026 business dashboard frame (sidebar, top bar,
  // notifications drawer). See components/Dashboard/v2026/BizShell.tsx.
  if (isBusiness) return <BizShell>{children}</BizShell>;

  // Personal sessions: unchanged.
  return (
    <div className="min-h-screen ">
      <UserSidebar />
      <div className="flex flex-col min-h-screen ml-0 md:ml-56">
        <main className="flex-1 p-4 ">{children}</main>
      </div>
    </div>
  );
}
