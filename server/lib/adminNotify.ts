import AdminNotification from "@/server/models/AdminNotification.model";
import logger from "@/lib/logger";

// Notifications for super admins (the bell in the super-admin panel).

type AdminNotice = {
  kind: string;
  title: string;
  body: string;
  business_id?: string | null;
  href?: string | null;
  /** Same key, same event: stored once. */
  dedupe_key?: string | null;
};

/** Store a notification for the super admins. Never throws: a failure is logged. */
export async function notifyAdmins(n: AdminNotice): Promise<void> {
  try {
    await AdminNotification.create({
      kind: n.kind,
      title: n.title.slice(0, 140),
      body: n.body.slice(0, 400),
      business_id: n.business_id ?? null,
      href: n.href ?? null,
      dedupe_key: n.dedupe_key ?? null,
    });
  } catch (err: any) {
    if (err?.code === 11000) return; // already stored
    logger.error({ err, kind: n.kind }, "Could not store admin notification");
  }
}

/** A business has asked to be verified (first time or again after a rejection). */
export function notifyVerificationRequested(business: {
  _id: unknown;
  business_name?: string | null;
  city?: string | null;
  base_city?: string | null;
  verification?: { submitted_at?: Date | string | null } | null;
}, resubmitted: boolean): Promise<void> {
  const id = String(business._id);
  const name = business.business_name || "A business";
  const where = business.city || business.base_city;
  const submitted = business.verification?.submitted_at ? new Date(business.verification.submitted_at).toISOString() : new Date().toISOString();
  return notifyAdmins({
    kind: "business_verification_requested",
    title: resubmitted ? "Verification requested again" : "Verification requested",
    body: `${name}${where ? ` (${where})` : ""} ${resubmitted ? "made changes and asked to be verified again" : "asked to be verified"}.`,
    business_id: id,
    href: `/super-admin/businesses?highlight=${id}`,
    dedupe_key: `verification_requested:${id}:${submitted}`,
  });
}

/** A notification as the panel shows it, read or not for this admin. */
export function adminNotificationView(n: any, adminId: string) {
  return {
    id: String(n._id),
    kind: n.kind,
    title: n.title,
    body: n.body,
    business_id: n.business_id ?? null,
    href: n.href ?? null,
    created_at: n.created_at,
    is_read: (n.read_by ?? []).some((x: unknown) => String(x) === adminId),
  };
}
