import logger from "@/lib/logger";
import AuditLog, { type AuditArea } from "@/server/models/AuditLog.model";

export type AuditActor = { adminId: string; name?: string | null; email?: string | null };

export type AuditEntry = {
  area: AuditArea;
  /** Machine name: "<thing>.<verb>", e.g. "business.block". */
  action: string;
  target?: { type: string; id?: string | null; label?: string | null };
  /** One plain sentence shown in the audit log. */
  summary: string;
  details?: Record<string, unknown> | null;
};

/**
 * Write one audit-log line for something an admin just did. Call it after the
 * action succeeded. It never throws: a failed log write is logged, and the
 * admin's action still stands.
 */
export async function recordAudit(actor: AuditActor, entry: AuditEntry): Promise<void> {
  try {
    await AuditLog.create({
      admin_id: actor.adminId,
      admin_name: actor.name ?? "",
      admin_email: actor.email ?? "",
      area: entry.area,
      action: entry.action.slice(0, 80),
      target_type: entry.target?.type ?? null,
      target_id: entry.target?.id ? String(entry.target.id) : null,
      target_label: entry.target?.label ? String(entry.target.label).slice(0, 200) : null,
      summary: entry.summary.slice(0, 400),
      details: entry.details ?? null,
    });
  } catch (err) {
    logger.error({ err, action: entry.action }, "Failed to write an audit-log line");
  }
}
