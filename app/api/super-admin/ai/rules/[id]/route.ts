import { NextResponse } from "next/server";
import { connectToDb } from "@/lib/db";
import { requireSuperAdmin } from "@/server/lib/superAdminAuth";
import { recordAudit } from "@/server/lib/audit";
import { getSettings, setSetting } from "@/server/lib/platformSettings";
import { ASK_SETTING_KEYS, checkSafetyRule, readSafetyRules } from "@/server/lib/askLog";

// One Ask WHA safety rule.
// PATCH { topic, instruction } → { data: rule }
// DELETE → { data: { id } }

type Ctx = { params: Promise<{ id: string }> };

const notFound = () => NextResponse.json({ error: "Rule not found" }, { status: 404 });

async function currentRules() {
  const saved = await getSettings<Record<string, unknown>>({ [ASK_SETTING_KEYS.safetyRules]: [] });
  return readSafetyRules(saved[ASK_SETTING_KEYS.safetyRules]);
}

export async function PATCH(req: Request, { params }: Ctx) {
  try {
    const auth = await requireSuperAdmin();
    if (!auth.ok) return auth.response;
    const { id } = await params;
    const checked = checkSafetyRule(await req.json().catch(() => null));
    if (!checked.ok) return NextResponse.json({ error: checked.message, field: checked.field }, { status: 400 });

    await connectToDb();
    const rules = await currentRules();
    const before = rules.find((r) => r.id === id);
    if (!before) return notFound();
    const rule = { id, topic: checked.topic, instruction: checked.instruction };
    await setSetting(ASK_SETTING_KEYS.safetyRules, rules.map((r) => (r.id === id ? rule : r)), auth.adminId);
    await recordAudit(auth, {
      area: "settings",
      action: "ask_rule.update",
      target: { type: "ask_rule", id, label: rule.topic },
      summary: `Changed the Ask WHA safety rule “${rule.topic}”`,
      details: { before: { topic: before.topic, instruction: before.instruction }, after: { topic: rule.topic, instruction: rule.instruction } },
    });
    return NextResponse.json({ data: rule, message: "Rule saved" });
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || "Internal Server Error" }, { status: 500 });
  }
}

export async function DELETE(_req: Request, { params }: Ctx) {
  try {
    const auth = await requireSuperAdmin();
    if (!auth.ok) return auth.response;
    const { id } = await params;

    await connectToDb();
    const rules = await currentRules();
    const before = rules.find((r) => r.id === id);
    if (!before) return notFound();
    await setSetting(ASK_SETTING_KEYS.safetyRules, rules.filter((r) => r.id !== id), auth.adminId);
    await recordAudit(auth, {
      area: "settings",
      action: "ask_rule.delete",
      target: { type: "ask_rule", id, label: before.topic },
      summary: `Removed the Ask WHA safety rule “${before.topic}”`,
      details: { instruction: before.instruction },
    });
    return NextResponse.json({ data: { id }, message: "Rule removed" });
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || "Internal Server Error" }, { status: 500 });
  }
}
