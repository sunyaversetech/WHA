import ServicePage from "@/components/Dashboard/Inventory/Service";
import { SectionPage } from "@/components/Dashboard/v2026/SectionTabs";

export default function InventoryPage() {
  return (
    <SectionPage section="catalog">
      <ServicePage />
    </SectionPage>
  );
}
