"use client";
// The business dashboard's navigation (2026 design): a navy rail with the
// business card, the main sections and a link to the public page. On screens
// narrower than lg it is a slide-in drawer opened from the top bar.
import { useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSession } from "next-auth/react";
import {
  BarChart3,
  CalendarDays,
  Home,
  LayoutGrid,
  List,
  Settings,
  Star,
  Users,
  UserRound,
  Wallet,
  X,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useBizReviews, useBusinessDetail } from "@/components/Dashboard/v2026/api";

type NavItem = {
  key: string;
  label: string;
  href: string;
  icon: LucideIcon;
  /** Other paths that belong to this section. */
  also?: string[];
};

export const BIZ_NAV: NavItem[] = [
  { key: "home", label: "Home", href: "/dashboard", icon: Home },
  { key: "calendar", label: "Calendar", href: "/dashboard/calendar", icon: CalendarDays },
  {
    key: "bookings",
    label: "Bookings",
    href: "/dashboard/bookings",
    icon: List,
    also: ["/dashboard/reservations", "/dashboard/todayreservations"],
  },
  { key: "clients", label: "Clients", href: "/dashboard/clients", icon: UserRound },
  {
    key: "catalog",
    label: "Catalog",
    href: "/dashboard/services",
    icon: LayoutGrid,
    also: ["/dashboard/events", "/dashboard/deals", "/dashboard/resources", "/dashboard/inventory"],
  },
  { key: "team", label: "Team & roster", href: "/dashboard/employees", icon: Users },
  { key: "reviews", label: "Reviews", href: "/dashboard/reviews", icon: Star },
  { key: "reports", label: "Reports", href: "/dashboard/reports", icon: BarChart3 },
  { key: "payouts", label: "Payouts", href: "/dashboard/payouts", icon: Wallet },
  { key: "settings", label: "Settings", href: "/dashboard/settings", icon: Settings },
];

export function isNavActive(item: NavItem, pathname: string) {
  if (item.href === "/dashboard") return pathname === "/dashboard";
  return [item.href, ...(item.also ?? [])].some((p) => pathname === p || pathname.startsWith(p + "/"));
}

const nameSlug = (s?: string | null) => (s ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");

function NavBody({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  const { data: session } = useSession();
  const { data: biz } = useBusinessDetail();
  const { data: reviews } = useBizReviews();
  const needReply = (reviews ?? []).filter((r) => !r.replies?.length).length;

  const name = biz?.name ?? session?.user?.business_name ?? session?.user?.name ?? "Your business";
  const city = biz?.city ?? null;
  const ini = name
    .replace(/[^A-Za-z ]/g, "")
    .split(" ")
    .filter(Boolean)
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
  const pageSlug = biz?.slug || nameSlug(name);

  return (
    <>
      <div className="flex items-center gap-2.5 px-1.5 pb-1.5">
        <span aria-hidden="true" className="flex h-[34px] w-[34px] items-center justify-center rounded-[10px] bg-wha-blue font-display text-sm font-bold">
          W
        </span>
        <span className="font-label text-xs font-semibold tracking-[1.4px] text-[#9DB6E3]">WHA FOR BUSINESS</span>
      </div>

      <div className="mb-3.5 mt-1.5 flex items-center gap-2.5 rounded-xl border border-white/15 bg-white/5 p-2.5">
        {biz?.image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={biz.image} alt="" className="h-[34px] w-[34px] shrink-0 rounded-[10px] bg-white object-cover" />
        ) : (
          <span aria-hidden="true" className="flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-[10px] bg-white text-xs font-bold text-wha-navy">
            {ini || "W"}
          </span>
        )}
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-sm font-semibold">{name}</span>
          {city ? <span className="truncate text-xs text-[#A9B8CF]">{city}</span> : null}
        </span>
      </div>

      <nav aria-label="Business navigation" className="flex flex-col gap-1">
        {BIZ_NAV.map((item) => {
          const active = isNavActive(item, pathname);
          const Icon = item.icon;
          return (
            <Link
              key={item.key}
              href={item.href}
              onClick={onNavigate}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex min-h-[42px] w-full items-center gap-2.5 rounded-[10px] px-2.5 text-sm font-medium transition-[background-color,color,transform] duration-300 hover:translate-x-[3px] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-wha-blue-soft motion-reduce:hover:translate-x-0",
                active ? "bg-white/12 text-white" : "text-[#C9D6EE] hover:bg-white/5 hover:text-white",
              )}>
              <Icon size={18} strokeWidth={2} aria-hidden="true" />
              <span className="flex-1 text-left">{item.label}</span>
              {item.key === "reviews" && needReply > 0 ? (
                <span className="flex h-5 min-w-[22px] items-center justify-center rounded-full bg-wha-blue px-[7px] text-[11px] font-bold">
                  <span className="sr-only">, </span>
                  {needReply}
                  <span className="sr-only"> need a reply</span>
                </span>
              ) : null}
            </Link>
          );
        })}
      </nav>

      <span className="flex-1" />
      {pageSlug ? (
        <Link href={`/businesses/${pageSlug}`} target="_blank" className="p-2.5 text-[13px] text-[#A9B8CF] hover:text-white">
          View my page on WHA ↗
        </Link>
      ) : null}
    </>
  );
}

export default function Sidebar({
  mobileOpen = false,
  onClose,
}: {
  mobileOpen?: boolean;
  onClose?: () => void;
}) {
  const pathname = usePathname();
  const closeRef = useRef<HTMLButtonElement>(null);

  // Close the drawer when the page changes.
  useEffect(() => {
    onClose?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  useEffect(() => {
    if (!mobileOpen) return;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose?.();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [mobileOpen, onClose]);

  return (
    <>
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-60 flex-col gap-1 overflow-y-auto bg-wha-navy px-3.5 pb-4 pt-[18px] text-white [scrollbar-width:thin] lg:flex">
        <NavBody />
      </aside>

      {mobileOpen ? (
        <div className="lg:hidden">
          <div className="fixed inset-0 z-[55] bg-wha-navy/40" onClick={onClose} />
          <aside
            role="dialog"
            aria-modal="true"
            aria-label="Business navigation"
            className="fixed inset-y-0 left-0 z-[56] flex w-[min(280px,85vw)] flex-col gap-1 overflow-y-auto bg-wha-navy px-3.5 pb-4 pt-[18px] text-white motion-safe:animate-in motion-safe:slide-in-from-left-10">
            <button
              ref={closeRef}
              type="button"
              onClick={onClose}
              aria-label="Close menu"
              className="absolute right-3 top-3 flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white">
              <X size={18} aria-hidden="true" />
            </button>
            <NavBody onNavigate={onClose} />
          </aside>
        </div>
      ) : null}
    </>
  );
}
