import EventsBackend from "@/components/Dashboard/Events/EventsPage";
import { SectionPage } from "@/components/Dashboard/v2026/SectionTabs";

export default function EventsPage() {
  return (
    <SectionPage section="catalog">
      <EventsBackend />
    </SectionPage>
  );
}
