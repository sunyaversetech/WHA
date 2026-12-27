import type { Metadata } from "next";
import PlannedSection from "@/components/SuperAdmin/console/PlannedSection";

export const metadata: Metadata = { title: "Rewards points · Admin" };

// Designed, not connected: no backend for this section yet.
export default function Page() {
  return <PlannedSection id="rewards" />;
}
