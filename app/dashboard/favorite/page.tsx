import AccountShell from "@/components/Account/AccountShell";
import AccountSaved from "@/components/Account/AccountSaved";

export const metadata = {
  title: "Saved",
  description: "Events, places and deals you've saved.",
};

export default function SavedPage() {
  return (
    <AccountShell>
      <AccountSaved />
    </AccountShell>
  );
}
