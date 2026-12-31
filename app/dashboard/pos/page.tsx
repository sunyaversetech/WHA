import { Suspense } from "react";
import PosPage from "@/components/Dashboard/v2026/pos/PosPage";

// PosPage reads ?booking= (Take payment on a booking), which needs a boundary.
export default function Page() {
  return (
    <Suspense fallback={null}>
      <PosPage />
    </Suspense>
  );
}
