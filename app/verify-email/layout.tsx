import { buildMetadata, SITE_NAME } from "@/lib/seo";

export const metadata = buildMetadata({
  title: `Verify Email | ${SITE_NAME}`,
  description: "Verify your email address for What's Happening Australia.",
  path: "/verify-email",
  noindex: true,
});

export default function VerifyEmailLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
