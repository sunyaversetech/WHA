import type { Metadata } from "next";
import RewardsAdmin from "@/components/SuperAdmin/Rewards/RewardsAdmin";

export const metadata: Metadata = { title: "Rewards points · Admin" };

export default function Page() {
  return <RewardsAdmin />;
}
