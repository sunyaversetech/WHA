import type { Metadata } from "next";
import FeaturedAdmin from "@/components/SuperAdmin/Featured/FeaturedAdmin";

export const metadata: Metadata = { title: "Featured & collections · Admin" };

export default function Page() {
  return <FeaturedAdmin />;
}
