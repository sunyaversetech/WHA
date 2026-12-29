import type { LucideIcon } from "lucide-react";
import {
  BadgeCheck,
  BarChart3,
  BellRing,
  Building2,
  CalendarDays,
  CalendarRange,
  CircleDollarSign,
  CircleHelp,
  Gift,
  House,
  LayoutGrid,
  ListChecks,
  MessageSquareWarning,
  Newspaper,
  Settings,
  ShieldHalf,
  Sparkles,
  Star,
  Tag,
  TriangleAlert,
  Users,
  Wallet,
} from "lucide-react";

export type ConsoleNavItem = {
  key: string;
  label: string;
  href: string;
  icon: LucideIcon;
  /** No backend yet: the page explains what it will do. */
  soon?: boolean;
  /** Only for the "super" role; hidden from limited admins (see SuperOnly). */
  superOnly?: boolean;
  /** Other paths that should highlight this item. */
  also?: string[];
};

export type ConsoleNavGroup = { title: string; items: ConsoleNavItem[] };

export const CONSOLE_NAV: ConsoleNavGroup[] = [
  { title: "", items: [{ key: "overview", label: "Overview", href: "/super-admin", icon: House }] },
  {
    title: "Operations",
    items: [
      { key: "verify", label: "Verification", href: "/super-admin/verification", icon: BadgeCheck },
      { key: "businesses", label: "Businesses", href: "/super-admin/businesses", icon: Building2 },
      { key: "customers", label: "Customers", href: "/super-admin/customers", icon: Users, also: ["/super-admin/users"] },
      { key: "bookings", label: "Bookings & orders", href: "/super-admin/bookings", icon: CalendarRange },
      { key: "disputes", label: "Refunds & disputes", href: "/super-admin/disputes", icon: TriangleAlert, soon: true },
    ],
  },
  {
    title: "Marketplace",
    items: [
      { key: "featured", label: "Featured & collections", href: "/super-admin/featured", icon: Star },
      { key: "events", label: "Events", href: "/super-admin/events", icon: CalendarDays },
      { key: "promos", label: "Promo codes & deals", href: "/super-admin/promos", icon: Tag, also: ["/super-admin/deals"] },
      { key: "taxonomy", label: "Categories & cities", href: "/super-admin/categories", icon: LayoutGrid },
      { key: "moderation", label: "Reviews & reports", href: "/super-admin/moderation", icon: MessageSquareWarning, soon: true },
      { key: "blog", label: "Blog", href: "/super-admin/blogs", icon: Newspaper },
    ],
  },
  {
    title: "Money",
    items: [
      { key: "payouts", label: "Payouts", href: "/super-admin/payouts", icon: Wallet, superOnly: true },
      { key: "fees", label: "Fees & plans", href: "/super-admin/fees", icon: CircleDollarSign, soon: true, superOnly: true },
      { key: "rewards", label: "Rewards points", href: "/super-admin/rewards", icon: Gift, superOnly: true },
    ],
  },
  {
    title: "Insights & growth",
    items: [
      { key: "reports", label: "Reports", href: "/super-admin/reports", icon: BarChart3 },
      { key: "ai", label: "Ask WHA (AI)", href: "/super-admin/ai", icon: Sparkles, soon: true },
      { key: "campaigns", label: "Notifications & campaigns", href: "/super-admin/campaigns", icon: BellRing, soon: true },
      { key: "support", label: "Support tickets", href: "/super-admin/support", icon: CircleHelp, soon: true },
    ],
  },
  {
    title: "Admin",
    items: [
      { key: "team", label: "Admin team & roles", href: "/super-admin/team", icon: ShieldHalf, soon: true, superOnly: true },
      { key: "audit", label: "Audit log", href: "/super-admin/audit", icon: ListChecks, soon: true },
      { key: "settings", label: "Platform settings", href: "/super-admin/settings", icon: Settings, soon: true, superOnly: true },
    ],
  },
];

export function isActive(item: ConsoleNavItem, pathname: string): boolean {
  if (item.href === "/super-admin") return pathname === "/super-admin";
  return [item.href, ...(item.also ?? [])].some((p) => pathname === p || pathname.startsWith(p + "/"));
}
