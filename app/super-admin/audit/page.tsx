import type { Metadata } from "next";
import AuditScreen from "@/components/SuperAdmin/Audit/AuditScreen";

export const metadata: Metadata = { title: "Audit log · Admin" };

export default function Page() {
  return <AuditScreen />;
}
