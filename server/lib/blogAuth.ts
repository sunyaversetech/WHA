import type { Session } from "next-auth";
import { BLOG_ADMIN_EMAIL } from "@/lib/constants/blog";

export function isBlogAdmin(session: Session | null): boolean {
  return (
    !!session &&
    session.user?.category === "super-admin" &&
    session.user?.email?.toLowerCase() === BLOG_ADMIN_EMAIL
  );
}
