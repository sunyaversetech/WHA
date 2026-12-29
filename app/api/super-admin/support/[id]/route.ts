import { NextRequest, NextResponse } from "next/server";
import mongoose from "mongoose";
import { connectToDb } from "@/lib/db";
import User from "@/server/models/Auth.model";
import SupportTicket, { TICKET_PRIORITIES, TICKET_STATUSES, type TicketPriority, type TicketStatus } from "@/server/models/SupportTicket.model";
import { requireSuperAdmin } from "@/server/lib/superAdminAuth";
import { recordAudit } from "@/server/lib/audit";
import { displayName, isTicketId, readJsonObject } from "@/server/lib/support";
import { ADMIN_ACCOUNTS, loadAdminTicket } from "@/server/lib/supportAdmin";

// One support ticket.
// GET   → { data: ticket with messages }
// PATCH { assigned_to?: admin id | null, priority?: "low"|"normal"|"high", status?: "open"|"waiting"|"solved" }
//       → { data: ticket with messages, message }
// Each change made by PATCH is written to the audit log.

type Ctx = { params: Promise<{ id: string }> };

const STATUS_WORDS: Record<TicketStatus, string> = { open: "open", waiting: "waiting on the person", solved: "solved" };

export async function GET(_req: NextRequest, { params }: Ctx) {
  try {
    const auth = await requireSuperAdmin();
    if (!auth.ok) return auth.response;
    const { id } = await params;
    if (!isTicketId(id)) return NextResponse.json({ error: "Ticket not found" }, { status: 404 });

    await connectToDb();
    const ticket = await loadAdminTicket(id);
    if (!ticket) return NextResponse.json({ error: "Ticket not found" }, { status: 404 });
    return NextResponse.json({ data: ticket });
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || "Internal Server Error" }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest, { params }: Ctx) {
  try {
    const auth = await requireSuperAdmin();
    if (!auth.ok) return auth.response;
    const { id } = await params;
    if (!isTicketId(id)) return NextResponse.json({ error: "Ticket not found" }, { status: 404 });

    const body = await readJsonObject(req);
    if (!body) return NextResponse.json({ error: "Send a JSON object" }, { status: 400 });
    const unknown = Object.keys(body).find((k) => !["assigned_to", "priority", "status"].includes(k));
    if (unknown) return NextResponse.json({ error: `Unknown field: ${unknown}` }, { status: 400 });

    const has = (k: string) => Object.prototype.hasOwnProperty.call(body, k);
    if (!has("assigned_to") && !has("priority") && !has("status")) {
      return NextResponse.json({ error: "Nothing to change" }, { status: 400 });
    }
    if (has("priority") && !TICKET_PRIORITIES.includes(body.priority as TicketPriority)) {
      return NextResponse.json({ error: `priority must be one of: ${TICKET_PRIORITIES.join(", ")}` }, { status: 400 });
    }
    if (has("status") && !TICKET_STATUSES.includes(body.status as TicketStatus)) {
      return NextResponse.json({ error: `status must be one of: ${TICKET_STATUSES.join(", ")}` }, { status: 400 });
    }
    if (has("assigned_to") && body.assigned_to !== null && !isTicketId(body.assigned_to)) {
      return NextResponse.json({ error: "assigned_to must be an admin's id, or null" }, { status: 400 });
    }

    await connectToDb();
    const before = await SupportTicket.findById(id).select("number subject priority status assigned_to").lean<any>();
    if (!before) return NextResponse.json({ error: "Ticket not found" }, { status: 404 });

    const set: Record<string, unknown> = {};
    const changes: { action: string; summary: string; details: Record<string, unknown> }[] = [];
    const label = `${before.number} · ${before.subject}`;

    if (has("assigned_to")) {
      const next = body.assigned_to as string | null;
      const prev = before.assigned_to ? String(before.assigned_to) : null;
      if (next !== prev) {
        let who = "";
        if (next) {
          const admin = await User.findOne({ ...ADMIN_ACCOUNTS, _id: next }).select("name first_name last_name email").lean<any>();
          if (!admin) return NextResponse.json({ error: "That person can't sign in to the console" }, { status: 400 });
          who = displayName(admin) || admin.email || "an admin";
        }
        set.assigned_to = next ? new mongoose.Types.ObjectId(next) : null;
        changes.push({
          action: next ? "ticket.assign" : "ticket.unassign",
          summary: next ? `Assigned ticket ${before.number} to ${next === auth.adminId ? "themselves" : who}.` : `Removed the assignee from ticket ${before.number}.`,
          details: { from: prev, to: next },
        });
      }
    }
    if (has("priority") && body.priority !== before.priority) {
      set.priority = body.priority;
      changes.push({
        action: "ticket.priority",
        summary: `Changed the priority of ticket ${before.number} from ${before.priority} to ${body.priority}.`,
        details: { from: before.priority, to: body.priority },
      });
    }
    if (has("status") && body.status !== before.status) {
      const status = body.status as TicketStatus;
      set.status = status;
      set.solved_at = status === "solved" ? new Date() : null;
      changes.push({
        action: status === "solved" ? "ticket.solve" : before.status === "solved" ? "ticket.reopen" : "ticket.status",
        summary: `Marked ticket ${before.number} as ${STATUS_WORDS[status]} (was ${STATUS_WORDS[before.status as TicketStatus] ?? before.status}).`,
        details: { from: before.status, to: status },
      });
    }

    if (changes.length) {
      await SupportTicket.updateOne({ _id: id }, { $set: set });
      for (const c of changes) {
        await recordAudit(auth, { area: "accounts", action: c.action, target: { type: "ticket", id, label }, summary: c.summary, details: c.details });
      }
    }

    const ticket = await loadAdminTicket(id);
    if (!ticket) return NextResponse.json({ error: "Ticket not found" }, { status: 404 });
    return NextResponse.json({ data: ticket, message: changes.length ? "Saved" : "Nothing changed" });
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || "Internal Server Error" }, { status: 500 });
  }
}
