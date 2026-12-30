import { NextResponse } from "next/server";
import { connectToDb } from "@/lib/db";
import AskLog, { ASK_LOG_KEEP_DAYS } from "@/server/models/AskLog.model";
import { requireSuperAdmin } from "@/server/lib/superAdminAuth";
import { getSettings } from "@/server/lib/platformSettings";
import { ASK_SETTING_KEYS, ASK_WHA_USES_MODEL, MAX_SAFETY_RULES, readSafetyRules } from "@/server/lib/askLog";

// Ask WHA for the admin console: GET returns the tiles, the settings and the
// safety rules in one go.
//   summary   counts from the anonymous question log (AskLog)
//   uses_model false today: Ask WHA reads questions with word rules, so the
//             token totals stay at zero and the model settings change nothing
//   settings  { enabled, log_questions }
//   rules     [{ id, topic, instruction }]

const DAY = 86_400_000;

export async function GET() {
  try {
    const auth = await requireSuperAdmin();
    if (!auth.ok) return auth.response;
    await connectToDb();

    const now = Date.now();
    const d7 = new Date(now - 7 * DAY);
    const d30 = new Date(now - 30 * DAY);
    const [q7, q30, none7, wider7, errors7, model, saved] = await Promise.all([
      AskLog.countDocuments({ created_at: { $gte: d7 } }),
      AskLog.countDocuments({ created_at: { $gte: d30 } }),
      AskLog.countDocuments({ created_at: { $gte: d7 }, results: 0, error: { $ne: true } }),
      AskLog.countDocuments({ created_at: { $gte: d7 }, results: { $gt: 0 }, relaxed: true }),
      AskLog.countDocuments({ created_at: { $gte: d7 }, error: true }),
      AskLog.aggregate<{ answers: number; input: number; output: number }>([
        { $match: { created_at: { $gte: d30 }, answered_by: "model" } },
        { $group: { _id: null, answers: { $sum: 1 }, input: { $sum: { $ifNull: ["$input_tokens", 0] } }, output: { $sum: { $ifNull: ["$output_tokens", 0] } } } },
      ]),
      getSettings<Record<string, unknown>>({
        [ASK_SETTING_KEYS.enabled]: true,
        [ASK_SETTING_KEYS.logQuestions]: true,
        [ASK_SETTING_KEYS.safetyRules]: [],
      }),
    ]);

    return NextResponse.json({
      summary: {
        questions_7d: q7,
        questions_30d: q30,
        no_results_7d: none7,
        looked_wider_7d: wider7,
        errors_7d: errors7,
        model_answers_30d: model[0]?.answers ?? 0,
        rules_answers_30d: q30 - (model[0]?.answers ?? 0),
        input_tokens_30d: model[0]?.input ?? 0,
        output_tokens_30d: model[0]?.output ?? 0,
      },
      uses_model: ASK_WHA_USES_MODEL,
      log_keep_days: ASK_LOG_KEEP_DAYS,
      settings: {
        enabled: saved[ASK_SETTING_KEYS.enabled] !== false,
        log_questions: saved[ASK_SETTING_KEYS.logQuestions] !== false,
      },
      rules: readSafetyRules(saved[ASK_SETTING_KEYS.safetyRules]),
      max_rules: MAX_SAFETY_RULES,
    });
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || "Internal Server Error" }, { status: 500 });
  }
}
