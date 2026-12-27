"use client";
import React, { Suspense, useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { Dialog } from "radix-ui";
import { Menu, Search } from "lucide-react";
import SuperAdminSidebar from "./Sidebar";
import NotificationBell from "./NotificationBell";
import { useAdminBusinesses } from "./console/api";
import { businessStatus, initials } from "./console/format";
import { LoadingState, focusRing } from "./console/ui";
import { cn } from "@/lib/utils";

// The admin console shell: navy side navigation, white top bar (search,
// notifications, who is signed in) and the scrolling page area. It covers the
// whole window so the public site's chrome never shows behind it.

function TopSearch() {
  const router = useRouter();
  const [q, setQ] = useState("");
  return (
    <form
      role="search"
      className="relative w-full max-w-[420px]"
      onSubmit={(e) => {
        e.preventDefault();
        const term = q.trim();
        router.push(term ? `/super-admin/businesses?q=${encodeURIComponent(term)}` : "/super-admin/businesses");
      }}>
      <label htmlFor="console-search" className="sr-only">
        Search businesses by name, owner or email
      </label>
      <Search
        aria-hidden="true"
        size={18}
        strokeWidth={2.2}
        className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-wha-muted"
      />
      <input
        id="console-search"
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Search businesses, owners or emails"
        className="h-10 w-full rounded-full border-0 bg-[#F2F5FA] pl-10 pr-4 text-sm text-wha-navy placeholder:text-wha-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wha-blue/40"
      />
    </form>
  );
}

function ConsoleChrome({ children, name }: { children: React.ReactNode; name: string }) {
  const [navOpen, setNavOpen] = useState(false);
  const { list } = useAdminBusinesses();

  // The console scrolls inside its own panes; stop the page behind it scrolling.
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);
  const waiting = list.filter((b) => businessStatus(b) === "in_review").length;
  const badges = { verify: waiting };

  return (
    <div className="fixed inset-0 z-40 flex overflow-hidden bg-[#F7F8FC] font-sans text-sm text-wha-navy">
      <div className="hidden h-full lg:flex">
        <SuperAdminSidebar badges={badges} />
      </div>

      <Dialog.Root open={navOpen} onOpenChange={setNavOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-[rgba(5,30,58,0.35)] lg:hidden" />
          <Dialog.Content className="fixed inset-y-0 left-0 z-50 flex shadow-xl data-[state=open]:animate-in data-[state=open]:slide-in-from-left-10 motion-reduce:animate-none lg:hidden">
            <Dialog.Title className="sr-only">Admin navigation</Dialog.Title>
            <Dialog.Description className="sr-only">Go to a section of the admin console</Dialog.Description>
            <SuperAdminSidebar badges={badges} onNavigate={() => setNavOpen(false)} />
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-[68px] shrink-0 items-center gap-3.5 border-b border-[#E8EDF5] bg-white px-4 sm:px-7">
          <button
            type="button"
            onClick={() => setNavOpen(true)}
            aria-label="Open navigation"
            className={cn(
              "flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#F2F5FA] text-wha-navy lg:hidden",
              focusRing,
            )}>
            <Menu aria-hidden="true" size={20} />
          </button>
          <TopSearch />
          <span className="flex-1" />
          <NotificationBell />
          <span className="hidden items-center gap-2.5 sm:flex">
            <span
              aria-hidden="true"
              className="flex h-[38px] w-[38px] items-center justify-center rounded-full bg-wha-ice text-sm font-bold">
              {initials(name)}
            </span>
            <span className="flex flex-col leading-tight">
              <span className="max-w-[160px] truncate text-sm font-semibold">{name}</span>
              <span className="text-xs text-wha-muted">Superadmin</span>
            </span>
          </span>
        </header>
        <main
          id="console-main"
          className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-4 pb-24 pt-6 sm:px-7 md:pb-10 [scrollbar-width:thin]">
          <Suspense fallback={<LoadingState />}>{children}</Suspense>
        </main>
      </div>
    </div>
  );
}

const SuperAdminLayoutContent = ({
  children,
}: {
  children: React.ReactNode;
}) => {
  const { data: session } = useSession();
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    if (session?.user?.category !== "super-admin") {
      router.push("/unauthorized");
    }
  }, [pathname, session, router]);

  // Nothing of the console renders for anyone else while the redirect runs.
  if (session?.user?.category !== "super-admin") return null;

  return <ConsoleChrome name={session.user.name || session.user.email || "Admin"}>{children}</ConsoleChrome>;
};

export default SuperAdminLayoutContent;
