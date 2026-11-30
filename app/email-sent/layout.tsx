import { buildMetadata, SITE_NAME } from "@/lib/seo";

export const metadata = buildMetadata({
  title: `Check Your Email | ${SITE_NAME}`,
  description: "We've sent you a verification email.",
  path: "/email-sent",
  noindex: true,
});

export default function EmailSentLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
