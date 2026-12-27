"use client";

// What a personal account sees at /dashboard (components/Dashboard/dashboard.tsx
// renders this for anyone who isn't a business). The 2026 design opens the
// account on "Bookings & tickets", so that is the account home.

import AccountShell from "@/components/Account/AccountShell";
import AccountBookings from "@/components/Account/AccountBookings";

export default function UserAccountMenu() {
  return (
    <AccountShell>
      <AccountBookings />
    </AccountShell>
  );
}
