import { AUDIT_AREAS, type AuditArea } from "@/server/models/AuditLog.model";
import type { AdminRole } from "@/server/lib/superAdminAuth";
import { DEFAULT_TZ, addDays, dayStart } from "@/server/lib/feedTime";

// Filters shared by the audit-log list and its CSV export
// (/api/super-admin/audit and /api/super-admin/audit/export).

// The limited "admin" role can't open money or settings, so it doesn't see
// what was done there either. Super admins see every area.
const LIMITED_AREAS: AuditArea[] = ["accounts", "content"];

export function areasFor(role: AdminRole): AuditArea[] {
  return role === "super" ? [...AUDIT_AREAS] : LIMITED_AREAS;
}

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const DAY = /^\d{4}-\d{2}-\d{2}$/;

function validDay(v: string): boolean {
  if (!DAY.test(v)) return false;
  const [y, m, d] = v.split("-").map(Number);
  const at = new Date(Date.UTC(y, m - 1, d));
  return at.getUTCFullYear() === y && at.getUTCMonth() === m - 1 && at.getUTCDate() === d;
}

export type AuditFilters =
  | {
      ok: true;
      /** The tab: one area, or "all" the caller may see. */
      area: AuditArea | "all";
      /** Areas this admin may see. */
      areas: AuditArea[];
      /** Search and dates only (no area), used for the per-tab counts. */
      base: Record<string, unknown>;
      /** `base` narrowed to the chosen tab. */
      filter: Record<string, unknown>;
    }
  | { ok: false; field: string; message: string };

/**
 * Reads ?area=&search=&from=&to= . Dates are whole days (YYYY-MM-DD) in
 * Sydney time, both included.
 */
export function auditFilters(q: URLSearchParams, role: AdminRole): AuditFilters {
  const areas = areasFor(role);
  const areaRaw = q.get("area") || "all";
  if (areaRaw !== "all" && !AUDIT_AREAS.includes(areaRaw as AuditArea)) {
    return { ok: false, field: "area", message: `area must be one of: all, ${AUDIT_AREAS.join(", ")}` };
  }
  const area = areaRaw as AuditArea | "all";

  const from = q.get("from") ?? "";
  const to = q.get("to") ?? "";
  if (from && !validDay(from)) return { ok: false, field: "from", message: "from must be a date like 2026-01-31" };
  if (to && !validDay(to)) return { ok: false, field: "to", message: "to must be a date like 2026-01-31" };
  if (from && to && from > to) return { ok: false, field: "to", message: "The end date is before the start date" };

  const and: Record<string, unknown>[] = [];
  const created: Record<string, Date> = {};
  if (from) created.$gte = dayStart(from, DEFAULT_TZ);
  if (to) created.$lt = dayStart(addDays(to, 1), DEFAULT_TZ);
  if (from || to) and.push({ created_at: created });

  const search = (q.get("search") ?? "").trim().slice(0, 100);
  if (search) {
    const rx = new RegExp(escapeRegex(search), "i");
    and.push({
      $or: [
        { admin_name: rx },
        { admin_email: rx },
        { target_label: rx },
        { target_id: rx },
        { action: rx },
        { summary: rx },
      ],
    });
  }

  const base: Record<string, unknown> = { area: { $in: areas } };
  if (and.length) base.$and = and;
  // A tab this role can't see matches nothing.
  const filter = area === "all" ? base : { ...base, area: areas.includes(area) ? area : { $in: [] } };
  return { ok: true, area, areas, base, filter };
}

export type AuditRow = {
  id: string;
  created_at: string;
  admin: { id: string; name: string | null; email: string | null };
  area: AuditArea;
  action: string;
  target: { type: string | null; id: string | null; label: string | null };
  summary: string;
  details: Record<string, unknown> | null;
};

export function auditRow(e: any): AuditRow {
  return {
    id: String(e._id),
    created_at: new Date(e.created_at).toISOString(),
    admin: { id: String(e.admin_id), name: e.admin_name || null, email: e.admin_email || null },
    area: e.area,
    action: e.action,
    target: { type: e.target_type ?? null, id: e.target_id ?? null, label: e.target_label ?? null },
    summary: e.summary ?? "",
    details: e.details && typeof e.details === "object" ? e.details : null,
  };
}
