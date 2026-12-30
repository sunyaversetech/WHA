import type { Metadata } from "next";
import ReportsAdmin from "@/components/SuperAdmin/Reports/ReportsAdmin";

export const metadata: Metadata = { title: "Reports · Admin" };

export default function Page() {
  return <ReportsAdmin />;
}
