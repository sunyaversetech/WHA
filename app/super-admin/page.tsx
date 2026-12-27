import type { Metadata } from "next";
import Overview from "@/components/SuperAdmin/Overview/Overview";

export const metadata: Metadata = { title: "Overview · Admin" };

export default function Home() {
  return <Overview />;
}
