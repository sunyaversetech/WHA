import { getServerSession, type Session } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import type { AuditActor } from "@/server/lib/audit";

// Who to name on an audit-log line, for the older admin routes that check the
// session themselves instead of calling requireSuperAdmin (superAdminAuth.ts).

/** The admin behind a session the route has already loaded and checked. */
export function sessionActor(session: Session): AuditActor {
  return {
    adminId: String(session.user.person_id ?? session.user.id),
    name: session.user.name ?? "",
    email: session.user.email ?? "",
  };
}

/**
 * For routes that only know the admin's id (the What's On feed routes): adds
 * the name and email from the session when it can be read.
 */
export async function actorForId(adminId: string): Promise<AuditActor> {
  const session = await getServerSession(authOptions).catch(() => null);
  if (session?.user && String(session.user.person_id ?? session.user.id) === adminId) return sessionActor(session);
  return { adminId };
}
