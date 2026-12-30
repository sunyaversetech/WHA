import { NextResponse } from "next/server";
import { connectToDb } from "@/lib/db";
import { requireSuperAdmin } from "@/server/lib/superAdminAuth";
import { recordAudit } from "@/server/lib/audit";
import { getSettings, setSetting } from "@/server/lib/platformSettings";
import { ASK_SETTING_KEYS, MAX_SAFETY_RULES, checkSafetyRule, newRuleId, readSafetyRules } from "@/server/lib/askLog";

// Ask WHA safety rules: short instructions written by admins for topics the
// assistant must handle with care. They are saved for a language model's
// instructions (server/lib/askLog.ts safetyRulesBlock); Ask WHA has no model
// today, so they change nothing yet.
// GET → { data: [{ id, topic, instruction }], max }
// POST { topic, instruction } → 201 { data: rule }

export async function GET() {
  try {
    const auth = await requireSuperAdmin();
    if (!auth.ok) return auth.response;
    await connectToDb();
    const saved = await getSettings<Record<string, unknown>>({ [ASK_SETTING_KEYS.safetyRules]: [] });
    return NextResponse.json({ data: readSafetyRules(saved[ASK_SETTING_KEYS.safetyRules]), max: MAX_SAFETY_RULES });
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || "Internal Server Error" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const auth = await requireSuperAdmin();
    if (!auth.ok) return auth.response;
    const checked = checkSafetyRule(await req.json().catch(() => null));
    if (!checked.ok) return NextResponse.json({ error: checked.message, field: checked.field }, { status: 400 });

    await connectToDb();
    // Read past the cache, so a rule saved a moment ago on another server isn't lost.
    const saved = await getSettings<Record<string, unknown>>({ [ASK_SETTING_KEYS.safetyRules]: [] });
    const rules = readSafetyRules(saved[ASK_SETTING_KEYS.safetyRules]);
    if (rules.length >= MAX_SAFETY_RULES) {
      return NextResponse.json({ error: `There can be at most ${MAX_SAFETY_RULES} rules. Remove one first.`, code: "TOO_MANY" }, { status: 409 });
    }
    const rule = { id: newRuleId(), topic: checked.topic, instruction: checked.instruction };
    await setSetting(ASK_SETTING_KEYS.safetyRules, [...rules, rule], auth.adminId);
    await recordAudit(auth, {
      area: "settings",
      action: "ask_rule.create",
      target: { type: "ask_rule", id: rule.id, label: rule.topic },
      summary: `Added the Ask WHA safety rule “${rule.topic}”`,
      details: { instruction: rule.instruction },
    });
    return NextResponse.json({ data: rule, message: "Rule added" }, { status: 201 });
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || "Internal Server Error" }, { status: 500 });
  }
}
