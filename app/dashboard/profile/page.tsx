import AccountShell from "@/components/Account/AccountShell";
import AccountProfile from "@/components/Account/AccountProfile";

export const metadata = {
  title: "Profile",
  description: "Your name, photo, mobile and address.",
};

export default function ProfilePage() {
  return (
    <AccountShell>
      <AccountProfile />
    </AccountShell>
  );
}
