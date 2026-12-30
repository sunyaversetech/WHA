import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { connectToDb } from "@/lib/db";
import User from "@/server/models/Auth.model";
import { requireSuperAdmin } from "@/server/lib/superAdminAuth";
import { MAX_ADJUSTMENT_POINTS, POINT_VALUE_AUD, adjustPoints } from "@/server/lib/points";
import logger from "@/lib/logger";
import { recordAudit } from "@/server/lib/audit";

// POST { user_id, points, reason }: add (points > 0) or remove (points < 0)
// reward points for one person. The ledger entry records the admin and the
// reason. A removal bigger than the usable balance is refused.

const invalid = (field: string, message: string) => NextResponse.json({ error: message, field }, { status: 400 });

export async function POST(req: Request) {
  try {
    const auth = await requireSuperAdmin({ superOnly: true });
    if (!auth.ok) return auth.response;

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) return invalid("body", "Send a JSON object");
    const { user_id, points, reason } = body as Record<string, unknown>;

    if (typeof user_id !== "string" || !mongoose.isValidObjectId(user_id)) return invalid("user_id", "user_id is not valid");
    if (typeof points !== "number" || !Number.isInteger(points) || points === 0) {
      return invalid("points", "points must be a whole number other than zero");
    }
    if (Math.abs(points) > MAX_ADJUSTMENT_POINTS) {
      return invalid("points", `One adjustment can move at most ${MAX_ADJUSTMENT_POINTS.toLocaleString("en-AU")} points`);
    }
    const why = typeof reason === "string" ? reason.trim() : "";
    if (why.length < 3 || why.length > 200) return invalid("reason", "Give a reason of 3 to 200 characters");

    await connectToDb();
    const user: any = await User.findOne({ _id: user_id, deletedAt: null }).select("_id email").lean();
    if (!user) return NextResponse.json({ error: "Customer not found", field: "user_id" }, { status: 404 });

    const result = await adjustPoints(user_id, points, { admin_id: auth.adminId, reason: why });
    if (!result.ok) {
      if (result.code === "INSUFFICIENT_BALANCE") {
        return NextResponse.json(
          {
            error: `This customer has ${result.balance.toLocaleString("en-AU")} points to use, so ${Math.abs(points).toLocaleString("en-AU")} can't be removed.`,
            field: "points",
            code: result.code,
            balance: result.balance,
          },
          { status: 409 },
        );
      }
      return invalid("points", "This adjustment is not valid");
    }

    logger.info({ admin: auth.adminId, user: user_id, points, entry: result.entry_id }, "Admin adjusted reward points");
    await recordAudit(auth, {
      area: "money",
      action: "points.adjust",
      target: { type: "customer", id: user_id, label: user.email ?? null },
      summary: `${points > 0 ? "Added" : "Removed"} ${Math.abs(points).toLocaleString("en-AU")} points: ${why}`,
      details: { points, balance_after: result.balance, entry_id: result.entry_id },
    });
    return NextResponse.json(
      {
        data: {
          entry_id: result.entry_id,
          user_id,
          points,
          balance: result.balance,
          pending: result.pending,
          balance_value: Math.round(result.balance * POINT_VALUE_AUD * 100) / 100,
        },
        message: points > 0 ? "Points added" : "Points removed",
      },
      { status: 201 },
    );
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || "Internal Server Error" }, { status: 500 });
  }
}
