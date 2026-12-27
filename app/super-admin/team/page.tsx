import type { Metadata } from "next";
import PlannedSection from "@/components/SuperAdmin/console/PlannedSection";

export const metadata: Metadata = { title: "Admin team & roles · Admin" };

// Designed, not connected: no backend for this section yet.
export default function Page() {
  return <PlannedSection id="team" />;
}
