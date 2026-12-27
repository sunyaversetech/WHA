import type { Metadata } from "next";
import PlannedSection from "@/components/SuperAdmin/console/PlannedSection";

export const metadata: Metadata = { title: "Reviews & reports · Admin" };

// Designed, not connected: no backend for this section yet.
export default function Page() {
  return <PlannedSection id="moderation" />;
}
