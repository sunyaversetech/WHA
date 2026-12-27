import DealsPage from "@/components/Dashboard/Deals/DealPage";
import { SectionPage } from "@/components/Dashboard/v2026/SectionTabs";

export default function BusinessDealsPage() {
  return (
    <SectionPage section="catalog">
      <DealsPage />
    </SectionPage>
  );
}
