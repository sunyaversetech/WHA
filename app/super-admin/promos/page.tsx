import type { Metadata } from "next";
import PromosAdmin from "@/components/SuperAdmin/Promos/PromosAdmin";

export const metadata: Metadata = { title: "Promo codes & deals · Admin" };

export default function Page() {
  return <PromosAdmin initialTab="deals" />;
}
