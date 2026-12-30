import type { Metadata } from "next";
import SuperOnly from "@/components/SuperAdmin/console/SuperOnly";
import RewardsAdmin from "@/components/SuperAdmin/Rewards/RewardsAdmin";

export const metadata: Metadata = { title: "Rewards points · Admin" };

export default function Page() {
  return (
    <SuperOnly title="Rewards points">
      <RewardsAdmin />
    </SuperOnly>
  );
}
