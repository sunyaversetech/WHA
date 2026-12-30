import type { Metadata } from "next";
import CampaignsAdmin from "@/components/SuperAdmin/Campaigns/CampaignsAdmin";

export const metadata: Metadata = { title: "Notifications & campaigns · Admin" };

export default function Page() {
  return <CampaignsAdmin />;
}
