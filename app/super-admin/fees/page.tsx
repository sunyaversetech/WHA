import type { Metadata } from "next";
import SuperOnly from "@/components/SuperAdmin/console/SuperOnly";
import FeesAdmin, { type FeesTab } from "@/components/SuperAdmin/Fees/FeesAdmin";

export const metadata: Metadata = { title: "Fees & plans · Admin" };

const TABS: FeesTab[] = ["plans", "rates", "invoices"];

export default async function Page({ searchParams }: { searchParams: Promise<{ tab?: string | string[] }> }) {
  const { tab } = await searchParams;
  const initial = TABS.find((t) => t === tab) ?? "plans";
  return (
    <SuperOnly title="Fees & plans">
      <FeesAdmin initialTab={initial} />
    </SuperOnly>
  );
}
