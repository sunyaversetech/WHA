import type { Metadata } from "next";
import SuperOnly from "@/components/SuperAdmin/console/SuperOnly";
import SettingsAdmin from "@/components/SuperAdmin/Settings/SettingsAdmin";

export const metadata: Metadata = { title: "Platform settings · Admin" };

export default function Page() {
  return (
    <SuperOnly title="Platform settings">
      <SettingsAdmin />
    </SuperOnly>
  );
}
