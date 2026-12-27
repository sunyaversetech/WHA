import AccountShell from "@/components/Account/AccountShell";
import AccountBookings from "@/components/Account/AccountBookings";

export const metadata = {
  title: "Bookings & tickets",
  description: "Your bookings, event tickets and vouchers in one place.",
};

export default function TicketsPage() {
  return (
    <AccountShell>
      <AccountBookings />
    </AccountShell>
  );
}
