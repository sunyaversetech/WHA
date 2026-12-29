import type { Metadata } from "next";
import SuperOnly from "@/components/SuperAdmin/console/SuperOnly";
import AdminInvoicePage from "@/components/SuperAdmin/Fees/AdminInvoicePage";

export const metadata: Metadata = { title: "Invoice · Admin" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <SuperOnly title="Invoice">
      <AdminInvoicePage id={id} />
    </SuperOnly>
  );
}
