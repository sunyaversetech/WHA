import type { Metadata } from "next";
import SuperAdminUser from "@/components/SuperAdmin/Users/SuperAdminUser";

export const metadata: Metadata = { title: "Customers · Admin" };

export default function Page() {
  return <SuperAdminUser />;
}
