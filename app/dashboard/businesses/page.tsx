import { Suspense } from "react";
import AccountShell from "@/components/Account/AccountShell";
import MyBusinesses from "@/components/Account/MyBusinesses";

export const metadata = {
  title: "My businesses",
  description: "The businesses you own or help run on WHA.",
};

export default function MyBusinessesPage() {
  return (
    <AccountShell>
      {/* MyBusinesses reads ?limit= with useSearchParams(). */}
      <Suspense fallback={null}>
        <MyBusinesses />
      </Suspense>
    </AccountShell>
  );
}
