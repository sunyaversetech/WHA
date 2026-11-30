import BlockedPage from "@/components/ResuableComponents/BlockedPage";
import { buildMetadata, SITE_NAME } from "@/lib/seo";

export const metadata = buildMetadata({
  title: `Account Blocked | ${SITE_NAME}`,
  description: "This account has been blocked.",
  path: "/blocked",
  noindex: true,
});

export default BlockedPage;
