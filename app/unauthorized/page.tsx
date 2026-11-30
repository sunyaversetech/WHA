import UnauthorizedPage from "@/components/ResuableComponents/UnauthorizedPage";
import { buildMetadata, SITE_NAME } from "@/lib/seo";

export const metadata = buildMetadata({
  title: `Unauthorized | ${SITE_NAME}`,
  description: "You don't have permission to view this page.",
  path: "/unauthorized",
  noindex: true,
});

export default UnauthorizedPage;
