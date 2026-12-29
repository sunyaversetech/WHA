import mongoose from "mongoose";
import User from "@/server/models/Auth.model";
import Business from "@/server/models/Business.model";
import SupportTicket from "@/server/models/SupportTicket.model";
import { displayName, messageView } from "./support";

// Support tickets as the admin console sees them.

const iso = (d: unknown) => (d ? new Date(d as string | Date).toISOString() : null);
const oid = (id: unknown) => new mongoose.Types.ObjectId(String(id));

export const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

type Lookups = {
  admins: Map<string, { id: string; name: string; email: string | null }>;
  businesses: Map<string, { id: string; name: string }>;
};

/** One query each for the admins and businesses named on these tickets. */
export async function lookupsFor(tickets: any[]): Promise<Lookups> {
  const adminIds = [...new Set(tickets.map((t) => t.assigned_to).filter(Boolean).map(String))];
  const businessIds = [
    ...new Set(
      tickets
        .flatMap((t) => [t.business_id, t.related?.type === "business" ? t.related.id : null])
        .filter((id) => id && mongoose.isValidObjectId(String(id)))
        .map(String),
    ),
  ];
  const [admins, businesses] = await Promise.all([
    adminIds.length
      ? User.find({ _id: { $in: adminIds.map(oid) } }).select("name first_name last_name email").lean<any[]>()
      : [],
    businessIds.length ? Business.find({ _id: { $in: businessIds.map(oid) } }).select("business_name").lean<any[]>() : [],
  ]);
  return {
    admins: new Map(admins.map((a) => [String(a._id), { id: String(a._id), name: displayName(a) || a.email || "Admin", email: a.email ?? null }])),
    businesses: new Map(businesses.map((b) => [String(b._id), { id: String(b._id), name: b.business_name || "Business" }])),
  };
}

export function adminTicketRow(t: any, look: Lookups) {
  const last = t.messages?.[t.messages.length - 1];
  const assignedId = t.assigned_to ? String(t.assigned_to) : null;
  const businessId = t.business_id ? String(t.business_id) : null;
  return {
    id: String(t._id),
    number: t.number as string,
    subject: t.subject as string,
    category: t.category as string,
    priority: t.priority as "low" | "normal" | "high",
    status: t.status as "open" | "waiting" | "solved",
    who: t.who as "customer" | "business",
    from: {
      name: t.name as string,
      email: t.email as string,
      /** Null when the person was not signed in. */
      user_id: t.user_id ? String(t.user_id) : null,
      /** The business they wrote for. `name` is null when it no longer exists. */
      business: businessId ? { id: businessId, name: look.businesses.get(businessId)?.name ?? null } : null,
    },
    /** `name` is null when that admin account no longer exists. */
    assigned_to: assignedId ? { id: assignedId, name: look.admins.get(assignedId)?.name ?? null } : null,
    created_at: iso(t.created_at) as string,
    last_message_at: iso(t.last_message_at) as string,
    last_message_from: (last?.from ?? "customer") as "customer" | "admin",
    message_count: (t.messages?.length ?? 0) as number,
    first_reply_at: iso(t.first_reply_at),
    solved_at: iso(t.solved_at),
  };
}

export function adminTicketDetail(t: any, look: Lookups) {
  const related = t.related
    ? {
        type: t.related.type as "booking" | "ticket_order" | "business" | "event",
        id: String(t.related.id),
        /** The business's name, when it is a business that still exists. */
        label: t.related.type === "business" ? look.businesses.get(String(t.related.id))?.name ?? null : null,
      }
    : null;
  return { ...adminTicketRow(t, look), related, messages: (t.messages ?? []).map(messageView) };
}

/** The ticket with everything the drawer shows, or null. */
export async function loadAdminTicket(id: string) {
  const t = await SupportTicket.findById(id).lean<any>();
  if (!t) return null;
  return adminTicketDetail(t, await lookupsFor([t]));
}

/** Accounts that can sign in to the console. */
export const ADMIN_ACCOUNTS = { category: "super-admin", deletedAt: null, isblocked: { $ne: true } } as const;
