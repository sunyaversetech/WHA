import { randomBytes } from "crypto";
import bcrypt from "bcryptjs";
import { NextResponse } from "next/server";
import { connectToDb } from "@/lib/db";
import logger from "@/lib/logger";
import User from "@/server/models/Auth.model";
import { requireSuperAdmin } from "@/server/lib/superAdminAuth";
import { recordAudit } from "@/server/lib/audit";
import { ADMIN_FIELDS, ROLE_LABEL, adminView, isAdminRole, sendAdminInviteEmail } from "@/server/lib/adminTeam";

// The admin team. Super admins only.
// GET   everyone who can open the console, oldest account first, with how
//       many people have each role.
// POST  { name, email, role: "super" | "admin" } invites a new admin. Only for
//       an email with no WHA account of any kind. The account gets a random
//       password nobody sees; the person chooses their own on the normal
//       "forgot password" page, which the invite email points them to.

const invalid = (field: string, message: string, status = 400) => NextResponse.json({ error: message, field }, { status });

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function GET() {
  try {
    const auth = await requireSuperAdmin({ superOnly: true });
    if (!auth.ok) return auth.response;

    await connectToDb();
    const rows = await User.find({ category: "super-admin" }).select(ADMIN_FIELDS).sort({ createdAt: 1, _id: 1 }).lean<any[]>();
    const data = rows.map((u) => adminView(u, auth.adminId));
    return NextResponse.json({
      data,
      counts: {
        super: data.filter((a) => a.role === "super").length,
        admin: data.filter((a) => a.role === "admin").length,
      },
    });
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || "Internal Server Error" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const auth = await requireSuperAdmin({ superOnly: true });
    if (!auth.ok) return auth.response;

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) return invalid("body", "Send a JSON object");
    const raw = body as Record<string, unknown>;

    const name = typeof raw.name === "string" ? raw.name.trim().replace(/\s+/g, " ") : "";
    if (name.length < 2 || name.length > 80) return invalid("name", "Enter the person's name (2 to 80 characters)");
    const email = typeof raw.email === "string" ? raw.email.trim().toLowerCase() : "";
    if (!email || email.length > 254 || !EMAIL.test(email)) return invalid("email", "Enter a valid email address");
    if (!isAdminRole(raw.role)) return invalid("role", 'role must be "super" or "admin"');
    const role = raw.role;

    await connectToDb();
    // Never turn an existing customer or business account into an admin.
    const taken = await User.exists({ email });
    if (taken) return invalid("email", "An account already uses this email. Use a different email address.", 409);

    // A long random password that is hashed and then thrown away.
    const password = await bcrypt.hash(randomBytes(48).toString("base64url"), 10);
    let created: any;
    try {
      created = await User.create({
        name,
        email,
        category: "super-admin",
        admin_role: role,
        provider: "credentials",
        password,
        emailVerified: new Date(),
      });
    } catch (err: any) {
      if (err?.code === 11000) return invalid("email", "An account already uses this email. Use a different email address.", 409);
      throw err;
    }

    const baseUrl = process.env.NEXT_PUBLIC_APP_URL || new URL(req.url).origin;
    const emailSent = await sendAdminInviteEmail({ to: email, name, role, invitedBy: auth.name, baseUrl });

    logger.info({ admin: auth.adminId, invited: String(created._id), role, emailSent }, "Admin invited");
    await recordAudit(auth, {
      area: "accounts",
      action: "admin.invite",
      target: { type: "admin", id: String(created._id), label: email },
      summary: `Invited ${name} as ${ROLE_LABEL[role]}${emailSent ? "" : " (the invite email could not be sent)"}`,
      details: { role, email_sent: emailSent },
    });

    return NextResponse.json(
      {
        data: adminView(created.toObject(), auth.adminId),
        email_sent: emailSent,
        message: emailSent ? "Invite sent" : "Admin added, but the invite email could not be sent",
      },
      { status: 201 },
    );
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || "Internal Server Error" }, { status: 500 });
  }
}
