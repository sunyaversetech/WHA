"use client";
import { useSession } from "next-auth/react";
import { PageHeader, Notice } from "./ui";

/**
 * Wraps a console page that only the "super" role may open. A limited admin
 * sees a short explanation instead (the API routes refuse them as well).
 */
export default function SuperOnly({ title, children }: { title: string; children: React.ReactNode }) {
  const { data: session, status } = useSession();
  if (status === "loading") return null;
  if (session?.user?.admin_role === "admin") {
    return (
      <div className="flex flex-col gap-5">
        <PageHeader title={title} />
        <Notice tone="amber">Your admin role can’t open this section. Ask a super admin if you need access.</Notice>
      </div>
    );
  }
  return <>{children}</>;
}
