"use client";

import { Suspense } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Home, Search, Calendar, User } from "lucide-react";
import { useSession } from "next-auth/react";

// "/" is What's On (the 2026 home page) and "/search" is Explore, so each
// gets its own tab, matching the top bar's main nav.
const NAV_LINKS = (isLoggedIn: boolean) => [
  { name: "What’s On", path: "/",                                          icon: Home     },
  { name: "Explore",  path: "/search",                                     icon: Search   },
  { name: "Activity", path: isLoggedIn ? "/activity" : "/auth",            icon: Calendar },
  { name: "Profile",  path: isLoggedIn ? "/dashboard" : "/auth",           icon: User     },
];

type NavLink = { name: string; path: string; icon: typeof Search };

// The actual nav markup, parameterized on buildPath so it can be rendered
// either with the real, search-param-aware version (CityAwareLinks below)
// or, as a Suspense fallback, with plain undecorated hrefs — never with
// nothing. buildPath only ever adds an optional ?city= for an
// already-browsing visitor; it's not something a crawler needs, so the
// plain-href fallback is a fully functional, fully crawlable nav on its
// own, not a placeholder.
function BottomNavLinks({
  links,
  isActive,
  buildPath,
}: {
  links: NavLink[];
  isActive: (path: string) => boolean;
  buildPath: (href: string) => string;
}) {
  return (
    <div className="flex items-stretch">
      {links.map(({ name, path, icon: Icon }) => {
        const active = isActive(path);
        return (
          <Link
            key={name}
            href={buildPath(path)}
            aria-label={name}
            aria-current={active ? "page" : undefined}
            className="relative flex-1 flex flex-col items-center justify-center py-2 gap-0.5
                       min-h-[58px] touch-manipulation
                       focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-wha-blue"
          >
            <Icon
              size={20}
              strokeWidth={active ? 2.5 : 1.8}
              className={`transition-colors duration-150 ${
                active ? "text-wha-navy" : "text-wha-muted"
              }`}
            />
            <span
              className={`text-[11px] font-bold tracking-tight transition-colors duration-150 ${
                active ? "text-wha-navy" : "text-wha-muted"
              }`}
            >
              {name}
            </span>
            {active && (
              <span className="absolute top-0 left-1/2 -translate-x-1/2 w-8 h-[3px] bg-wha-blue rounded-full" />
            )}
          </Link>
        );
      })}
    </div>
  );
}

function CityAwareLinks({
  links,
  isActive,
}: {
  links: NavLink[];
  isActive: (path: string) => boolean;
}) {
  const searchParams = useSearchParams();
  const currentCity = searchParams.get("city");
  const buildPath = (href: string) =>
    currentCity ? `${href}?city=${currentCity}` : href;
  return <BottomNavLinks links={links} isActive={isActive} buildPath={buildPath} />;
}

export default function BottomNav() {
  const { data: session } = useSession();
  const pathname = usePathname();

  // Explore covers /search and the /events and /deals lists; What's On is
  // the home page only.
  const isActive = (path: string) =>
    path === "/"
      ? pathname === "/"
      : path === "/search"
        ? pathname.startsWith("/search") || pathname === "/events" || pathname === "/deals"
        : pathname.startsWith(path);

  const links = NAV_LINKS(!!session);

  if (
    pathname.startsWith("/auth") ||
    pathname.startsWith("/business/new") ||
    pathname.startsWith("/embed/") ||
    pathname.startsWith("/pos/") ||
    pathname.startsWith("/site/")
  )
    return null;
  // Business accounts already have an always-visible icon-rail nav on
  // /dashboard routes; a second, customer-oriented bottom bar would
  // overlap it and confuse the business-specific nav.
  if (pathname.startsWith("/dashboard") && session?.user?.category === "business")
    return null;

  return (
    <nav
      data-wha-chrome
      aria-label="Mobile navigation"
      className="lg:hidden fixed bottom-0 left-0 right-0 z-50
                 bg-white/90 backdrop-blur-xl backdrop-saturate-[1.4]
                 border-t border-wha-line
                 shadow-[0_-6px_24px_rgba(5,30,58,0.08)]
                 pb-[env(safe-area-inset-bottom)]"
    >
      <Suspense fallback={<BottomNavLinks links={links} isActive={isActive} buildPath={(href) => href} />}>
        <CityAwareLinks links={links} isActive={isActive} />
      </Suspense>
    </nav>
  );
}
