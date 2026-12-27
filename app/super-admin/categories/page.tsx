import type { Metadata } from "next";
import TaxonomyAdmin from "@/components/SuperAdmin/Taxonomy/TaxonomyAdmin";

export const metadata: Metadata = { title: "Categories & cities · Admin" };

export default function Page() {
  return <TaxonomyAdmin />;
}
