import { Suspense } from "react";
import type { Metadata } from "next";
import DisputesAdmin from "@/components/SuperAdmin/Disputes/DisputesAdmin";

export const metadata: Metadata = { title: "Refunds & disputes · Admin" };

export default function Page() {
  // Suspense: the screen reads ?case= from the address.
  return (
    <Suspense fallback={null}>
      <DisputesAdmin />
    </Suspense>
  );
}
