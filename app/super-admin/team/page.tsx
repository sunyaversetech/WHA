import type { Metadata } from "next";
import SuperOnly from "@/components/SuperAdmin/console/SuperOnly";
import TeamScreen from "@/components/SuperAdmin/Team/TeamScreen";

export const metadata: Metadata = { title: "Admin team & roles · Admin" };

export default function Page() {
  return (
    <SuperOnly title="Admin team & roles">
      <TeamScreen />
    </SuperOnly>
  );
}
