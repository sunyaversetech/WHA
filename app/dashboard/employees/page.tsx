import { EmployeeTable } from "@/components/Dashboard/Employee/EmployeeTable";
import { SectionPage } from "@/components/Dashboard/v2026/SectionTabs";

export default function EmployeesPage() {
  return (
    <SectionPage section="team">
      <EmployeeTable />
    </SectionPage>
  );
}
