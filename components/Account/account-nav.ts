// The account tabs from the 2026 design, mapped to real routes, plus
// My businesses (a person adds and opens their businesses from their account).
// `match` lists every path that should mark the tab as current.

export type AccountTab = {
  key: "bookings" | "rewards" | "saved" | "payment" | "businesses" | "profile";
  label: string;
  /** Shorter label for the mobile tab bar. */
  short: string;
  href: string;
  match: string[];
};

export const ACCOUNT_TABS: AccountTab[] = [
  {
    key: "bookings",
    label: "Bookings & tickets",
    short: "Bookings",
    href: "/dashboard/my-bookings",
    match: ["/dashboard/my-bookings", "/dashboard/tickets", "/activity"],
  },
  {
    key: "rewards",
    label: "Rewards",
    short: "Rewards",
    href: "/dashboard/rewards",
    match: ["/dashboard/rewards"],
  },
  {
    key: "saved",
    label: "Saved",
    short: "Saved",
    href: "/dashboard/favorite",
    match: ["/dashboard/favorite", "/favorites"],
  },
  {
    key: "payment",
    label: "Payment methods",
    short: "Payment",
    href: "/dashboard/payment-methods",
    match: ["/dashboard/payment-methods"],
  },
  {
    // The businesses this person owns or helps run; add one from here.
    key: "businesses",
    label: "My businesses",
    short: "Businesses",
    href: "/dashboard/businesses",
    match: ["/dashboard/businesses"],
  },
  {
    key: "profile",
    label: "Profile",
    short: "Profile",
    href: "/dashboard/profile",
    match: ["/dashboard/profile"],
  },
];

/** The tab for a path. The bare /dashboard (account home) shows Bookings. */
export function activeTabFor(pathname: string | null): AccountTab["key"] | null {
  if (!pathname) return null;
  if (pathname === "/dashboard") return "bookings";
  const tab = ACCOUNT_TABS.find((t) =>
    t.match.some((m) => pathname === m || pathname.startsWith(m + "/")),
  );
  return tab?.key ?? null;
}
