import { Suspense } from "react";
import type { Metadata } from "next";
import ModerationAdmin from "@/components/SuperAdmin/Moderation/ModerationAdmin";

export const metadata: Metadata = { title: "Reviews & reports · Admin" };

export default function Page() {
  // Suspense: the screen reads ?report= from the address.
  return (
    <Suspense fallback={null}>
      <ModerationAdmin />
    </Suspense>
  );
}
