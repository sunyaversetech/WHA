import type { Metadata } from "next";
import PayoutsScreen from "@/components/SuperAdmin/Payouts/PayoutsScreen";

export const metadata: Metadata = { title: "Payouts · Admin" };

export default function Page() {
  return <PayoutsScreen />;
}
