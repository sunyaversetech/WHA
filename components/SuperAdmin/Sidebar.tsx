"use client";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSession } from "next-auth/react";
import { cn } from "@/lib/utils";
import { CONSOLE_NAV, isActive } from "./console/nav";
import { SoonTag, focusRing } from "./console/ui";

// Navy side navigation of the admin console. Sections without a backend yet
// are marked "Soon"; they open a page that explains what they will do.

const SuperAdminSidebar = ({
  badges,
  onNavigate,
}: {
  badges?: Partial<Record<string, number>>;
  onNavigate?: () => void;
}) => {
  const pathname = usePathname() ?? "";
  const { data: session } = useSession();
  // A limited admin doesn't see money, team or settings (the routes refuse too).
  const limited = session?.user?.admin_role === "admin";

  return (
    <nav
      aria-label="Admin navigation"
      className="flex h-full w-[248px] shrink-0 flex-col gap-1 overflow-y-auto bg-wha-navy px-3.5 pb-4 pt-5 text-white [scrollbar-width:thin]">
      <Link
        href="/super-admin"
        onClick={onNavigate}
        className={cn("mb-2 flex items-center gap-2.5 rounded-xl px-2 pb-3", focusRing)}>
        <span
          aria-hidden="true"
          className="flex h-[34px] w-[46px] shrink-0 items-center justify-center rounded-[10px] bg-white">
          <Image src="/wha/logo-mark.png" alt="" width={36} height={19} unoptimized className="h-[19px] w-auto" />
        </span>
        <span className="flex flex-col leading-tight">
          <span className="font-display text-[15px] font-bold">WHA Admin</span>
          <span className="text-xs text-[#A9BAD3]">What’s Happening Australia</span>
        </span>
      </Link>

      {CONSOLE_NAV.filter((group) => !limited || group.items.some((i) => !i.superOnly)).map((group, gi) => (
        <div key={group.title || gi} className="flex flex-col gap-0.5">
          {group.title ? (
            <span className="px-2.5 pb-1 pt-3 font-label text-[11px] font-semibold uppercase tracking-[1.2px] text-[#A9BAD3]">
              {group.title}
            </span>
          ) : null}
          {group.items.filter((item) => !(limited && item.superOnly)).map((item) => {
            const on = isActive(item, pathname);
            const badge = badges?.[item.key] ?? 0;
            const Icon = item.icon;
            return (
              <Link
                key={item.key}
                href={item.href}
                onClick={onNavigate}
                aria-current={on ? "page" : undefined}
                className={cn(
                  "flex h-10 items-center gap-3 rounded-[10px] px-2.5 text-sm font-semibold transition-colors",
                  on ? "bg-white text-wha-navy" : "text-white/90 hover:bg-white/10 hover:text-white",
                  "focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-wha-blue-soft",
                )}>
                <Icon aria-hidden="true" size={18} strokeWidth={2} />
                <span className="flex-1 truncate">{item.label}</span>
                {badge > 0 ? (
                  <span
                    className={cn(
                      "flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[11px] font-bold",
                      on ? "bg-wha-navy text-white" : "bg-wha-wattle text-wha-navy",
                    )}>
                    {badge > 99 ? "99+" : badge}
                    <span className="sr-only"> waiting</span>
                  </span>
                ) : item.soon ? (
                  <SoonTag className={on ? "bg-wha-ice text-wha-navy" : "text-[#A9BAD3]"} />
                ) : null}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );
};

export default SuperAdminSidebar;
