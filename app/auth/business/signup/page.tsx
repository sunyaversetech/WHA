import BusinessAccountFirst from "@/components/Auth/BusinessAccountFirst";
import { buildMetadata, SITE_NAME } from "@/lib/seo";

export const metadata = buildMetadata({
  title: `List Your Business | ${SITE_NAME}`,
  description: "Create a free WHA account, then add your business to list your services, events and deals on What's Happening Australia.",
  path: "/auth/business/signup",
  noindex: true,
});

export default BusinessAccountFirst;
