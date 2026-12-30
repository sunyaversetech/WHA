import type { Metadata } from "next";
import AiAdmin from "@/components/SuperAdmin/Ai/AiAdmin";

export const metadata: Metadata = { title: "Ask WHA (AI) · Admin" };

export default function Page() {
  return <AiAdmin />;
}
