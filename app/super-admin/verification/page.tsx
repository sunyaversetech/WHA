import type { Metadata } from "next";
import VerificationQueue from "@/components/SuperAdmin/Verification/VerificationQueue";

export const metadata: Metadata = { title: "Business verification · Admin" };

export default function Page() {
  return <VerificationQueue />;
}
