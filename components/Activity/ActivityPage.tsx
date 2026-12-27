"use client";

// /activity sits under the website's own top bar and footer, so the account
// shell leaves room for the fixed top bar.

import AccountShell from "@/components/Account/AccountShell";
import AccountBookings from "@/components/Account/AccountBookings";

export default function ActivityPage() {
  return (
    <AccountShell siteHeader>
      <AccountBookings />
    </AccountShell>
  );
}
