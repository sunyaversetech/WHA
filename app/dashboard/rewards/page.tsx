import AccountShell from "@/components/Account/AccountShell";
import AccountRewards from "@/components/Account/AccountRewards";

export const metadata = {
  title: "Rewards",
  description: "Your WHA points balance and history.",
};

export default function RewardsPage() {
  return (
    <AccountShell>
      <AccountRewards />
    </AccountShell>
  );
}
