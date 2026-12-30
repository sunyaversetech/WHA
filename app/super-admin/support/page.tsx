import type { Metadata } from "next";
import { Suspense } from "react";
import SupportScreen from "@/components/SuperAdmin/Support/SupportScreen";

export const metadata: Metadata = { title: "Support tickets · Admin" };

export default function Page() {
  // SupportScreen reads ?ticket= from the address, which needs a Suspense boundary.
  return (
    <Suspense fallback={null}>
      <SupportScreen />
    </Suspense>
  );
}
