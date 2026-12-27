import AccountShell from "@/components/Account/AccountShell";
import AccountPayment from "@/components/Account/AccountPayment";

export const metadata = {
  title: "Payment methods",
  description: "Cards saved to your WHA account.",
};

export default function PaymentMethodsPage() {
  return (
    <AccountShell>
      <AccountPayment />
    </AccountShell>
  );
}
