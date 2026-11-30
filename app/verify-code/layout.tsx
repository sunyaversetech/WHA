import { buildMetadata, SITE_NAME } from "@/lib/seo";

export const metadata = buildMetadata({
  title: `Verify Code | ${SITE_NAME}`,
  description: "Enter the verification code sent to your email.",
  path: "/verify-code",
  noindex: true,
});

export default function VerifyCodeLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
