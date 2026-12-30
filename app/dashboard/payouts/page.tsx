import { Suspense } from "react";
import PayoutsPage from "@/components/Dashboard/v2026/PayoutsPage";

// PayoutsPage reads ?setup= (the return from Stripe), which needs a boundary.
export default function Page() {
  return (
    <Suspense fallback={null}>
      <PayoutsPage />
    </Suspense>
  );
}
