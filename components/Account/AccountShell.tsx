"use client";

// The 2026 account layout: a side card (who you are, your points, the five
// account tabs, sign out) beside the page. Below the lg breakpoint the card
// becomes a compact header with a scrolling tab bar.
//
// Pages wrap themselves in <AccountShell>. If a layout higher up already
// rendered one (e.g. DashboardLayout for personal users), the inner one just
// renders its children, so wrapping twice is harmless.

import { createContext, Suspense, useContext } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { useSession } from "next-auth/react";
import { LogOut } from "lucide-react";
import { LogoutDialog } from "@/components/ui/LogoutDialog";
import { cn } from "@/lib/utils";
import { ACCOUNT_TABS, activeTabFor } from "./account-nav";
import { useAccountMe, useAccountPoints } from "./account-api";

const ShellContext = createContext(false);

export function initialsOf(name: string | undefined | null) {
  const parts = (name ?? "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function AccountAvatar({
  name,
  image,
  size = 54,
  className,
}: {
  name?: string | null;
  image?: string | null;
  size?: number;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      style={{ width: size, height: size }}
      className={cn(
        "relative flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-wha-navy font-bold text-white",
        size >= 54 ? "text-lg" : "text-sm",
        className,
      )}>
      {image ? (
        <Image
          src={image}
          alt=""
          fill
          sizes={`${size}px`}
          className="object-cover"
        />
      ) : (
        initialsOf(name)
      )}
    </span>
  );
}

function usePointsLabel() {
  const { data, isError } = useAccountPoints();
  if (isError) return null;
  if (!data) return "…";
  const n = data.balance;
  return `${n.toLocaleString("en-AU")} ${n === 1 ? "point" : "points"}`;
}

export default function AccountShell({
  children,
  siteHeader = false,
}: {
  children: React.ReactNode;
  /**
   * True when the page is shown under the website's fixed top bar (e.g.
   * /activity), so the layout leaves room for it. Under /dashboard there is no
   * site top bar, so the shell shows its own small link back to the site.
   */
  siteHeader?: boolean;
}) {
  const nested = useContext(ShellContext);
  const pathname = usePathname();
  const { data: session } = useSession();
  const { data: me } = useAccountMe();
  const pointsLabel = usePointsLabel();

  if (nested) return <>{children}</>;

  // Business accounts have their own dashboard; don't dress their pages up as
  // a personal account.
  if (session?.user?.category === "business")
    return <Suspense fallback={null}>{children}</Suspense>;

  const name = me?.name || session?.user?.name || "Your account";
  const image = session?.user?.image || me?.image || null;
  const current = activeTabFor(pathname);

  return (
    <ShellContext.Provider value={true}>
      <div className="min-h-screen w-full bg-wha-page font-sans text-wha-navy">
        <div
          className={cn(
            "mx-auto w-full max-w-[1280px] px-5 pb-28 sm:px-8 lg:px-14 lg:pb-16",
            // The site top bar renders its own spacer, so no extra offset here.
            "pt-5 lg:pt-8",
          )}>
          {!siteHeader && (
            <div className="mb-5 flex items-center justify-between gap-4 lg:mb-8">
              <Link
                href="/"
                aria-label="What's Happening Australia home"
                className="flex items-center rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wha-blue">
                <Image
                  src="/wha/logo.png"
                  alt="What's Happening Australia"
                  width={149}
                  height={40}
                  className="h-9 w-auto"
                  priority
                />
              </Link>
              <Link
                href="/"
                className="rounded-full px-4 py-2 text-sm font-bold text-wha-blue-dark hover:bg-wha-ice-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wha-blue">
                Browse what&apos;s on
              </Link>
            </div>
          )}

          <div className="flex flex-col gap-6 lg:flex-row lg:items-start lg:gap-10">
            {/* Desktop side card */}
            <nav
              aria-label="Account"
              className={cn(
                "sticky hidden w-[270px] shrink-0 flex-col gap-1 rounded-[26px] border border-wha-line bg-white p-[18px] lg:flex",
                siteHeader ? "top-[110px]" : "top-8",
              )}>
              <div className="flex items-center gap-3 px-1.5 pt-1 pb-4">
                <AccountAvatar name={name} image={image} />
                <span className="flex min-w-0 flex-col">
                  <span className="truncate font-display text-[19px] font-extrabold">
                    {name}
                  </span>
                  {pointsLabel && (
                    <span className="text-[13px] text-wha-muted">
                      {pointsLabel}
                    </span>
                  )}
                </span>
              </div>
              {ACCOUNT_TABS.map((tab) => {
                const on = current === tab.key;
                return (
                  <Link
                    key={tab.key}
                    href={tab.href}
                    aria-current={on ? "page" : undefined}
                    className={cn(
                      "flex h-11 w-full items-center rounded-xl px-3.5 text-[15px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wha-blue",
                      on
                        ? "bg-wha-ice-2 text-wha-navy"
                        : "text-wha-ink-2 hover:bg-wha-page",
                    )}>
                    {tab.label}
                  </Link>
                );
              })}
              <LogoutDialog>
                <button
                  type="button"
                  className="flex h-11 w-full items-center gap-2 rounded-xl px-3.5 text-left text-[15px] font-semibold text-wha-muted transition-colors hover:bg-wha-page focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wha-blue">
                  Sign out
                </button>
              </LogoutDialog>
            </nav>

            {/* Mobile / tablet header + tab bar */}
            <div className="flex flex-col gap-4 lg:hidden">
              <div className="flex items-center gap-3">
                <AccountAvatar name={name} image={image} size={46} />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate font-display text-lg font-extrabold">
                    {name}
                  </span>
                  {pointsLabel && (
                    <span className="text-[13px] text-wha-muted">
                      {pointsLabel}
                    </span>
                  )}
                </span>
                <LogoutDialog>
                  <button
                    type="button"
                    aria-label="Sign out"
                    className="flex h-11 w-11 items-center justify-center rounded-full border border-wha-line bg-white text-wha-muted hover:text-wha-navy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wha-blue">
                    <LogOut className="h-[18px] w-[18px]" aria-hidden="true" />
                  </button>
                </LogoutDialog>
              </div>
              <nav aria-label="Account" className="-mx-5 sm:-mx-8">
                <ul className="flex gap-2 overflow-x-auto px-5 pb-1 [scrollbar-width:none] sm:px-8 [&::-webkit-scrollbar]:hidden">
                  {ACCOUNT_TABS.map((tab) => {
                    const on = current === tab.key;
                    return (
                      <li key={tab.key} className="shrink-0">
                        <Link
                          href={tab.href}
                          aria-current={on ? "page" : undefined}
                          className={cn(
                            "flex h-10 items-center whitespace-nowrap rounded-full border-[1.5px] px-4 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wha-blue focus-visible:ring-offset-2",
                            on
                              ? "border-wha-navy bg-wha-navy text-white"
                              : "border-wha-line bg-white text-wha-navy",
                          )}>
                          {tab.short}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </nav>
            </div>

            <div className="flex min-w-0 flex-1 flex-col gap-5">
              {/* Some data hooks read the URL (useSearchParams), which needs a
                  Suspense boundary on statically rendered routes. */}
              <Suspense fallback={null}>{children}</Suspense>
            </div>
          </div>
        </div>
      </div>
    </ShellContext.Provider>
  );
}

/** The big page title used on every account page. */
export function AccountPageTitle({
  children,
  description,
  id,
}: {
  children: React.ReactNode;
  description?: React.ReactNode;
  id?: string;
}) {
  return (
    <div className="flex flex-col gap-2">
      <h1
        id={id}
        className="font-display text-[36px] leading-[1.05] font-extrabold tracking-[-0.04em] sm:text-[44px] lg:text-[52px]">
        {children}
      </h1>
      {description && (
        <p className="m-0 max-w-[620px] text-[15px] leading-relaxed text-wha-muted">
          {description}
        </p>
      )}
    </div>
  );
}
