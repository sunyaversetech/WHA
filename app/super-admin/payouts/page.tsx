import type { Metadata } from "next";
import SuperOnly from "@/components/SuperAdmin/console/SuperOnly";
import PayoutsScreen from "@/components/SuperAdmin/Payouts/PayoutsScreen";

export const metadata: Metadata = { title: "Payouts · Admin" };

export default function Page() {
  return (
    <SuperOnly title="Payouts">
      <PayoutsScreen />
    </SuperOnly>
  );
}
