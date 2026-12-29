import { NextResponse } from "next/server";
import { connectToDb } from "@/lib/db";
import { requireSuperAdmin } from "@/server/lib/superAdminAuth";
import { recordAudit } from "@/server/lib/audit";
import { getSettings, setSetting } from "@/server/lib/platformSettings";
import { ASK_SETTING_KEYS } from "@/server/lib/askLog";

// Ask WHA settings.
// GET → { data: { enabled, log_questions } }
// PATCH { enabled?: boolean, log_questions?: boolean } → the same, after saving.
//   log_questions  on: questions are kept (anonymous) for the console
//   enabled        stored for a language model; Ask WHA has none today, so it
//                  changes nothing yet

const FIELDS = { enabled: ASK_SETTING_KEYS.enabled, log_questions: ASK_SETTING_KEYS.logQuestions } as const;
const LABEL = { enabled: "the AI model for Ask WHA", log_questions: "the Ask WHA question log" } as const;

async function read() {
  const saved = await getSettings<Record<string, unknown>>({ [FIELDS.enabled]: true, [FIELDS.log_questions]: true });
  return { enabled: saved[FIELDS.enabled] !== false, log_questions: saved[FIELDS.log_questions] !== false };
}

export async function GET() {
  try {
    const auth = await requireSuperAdmin();
    if (!auth.ok) return auth.response;
    await connectToDb();
    return NextResponse.json({ data: await read() });
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || "Internal Server Error" }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  try {
    const auth = await requireSuperAdmin();
    if (!auth.ok) return auth.response;
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "Send a JSON object", field: "body" }, { status: 400 });
    const names = (Object.keys(FIELDS) as (keyof typeof FIELDS)[]).filter((k) => body[k] !== undefined);
    if (!names.length) return NextResponse.json({ error: "Nothing to change", field: "body" }, { status: 400 });
    for (const k of names) {
      if (typeof body[k] !== "boolean") return NextResponse.json({ error: `${k} must be true or false`, field: k }, { status: 400 });
    }

    await connectToDb();
    const before = await read();
    for (const k of names) {
      if (before[k] === body[k]) continue;
      await setSetting(FIELDS[k], body[k], auth.adminId);
      await recordAudit(auth, {
        area: "settings",
        action: `ask_wha.${k}`,
        target: { type: "setting", id: FIELDS[k], label: FIELDS[k] },
        summary: `Turned ${body[k] ? "on" : "off"} ${LABEL[k]}`,
        details: { before: before[k], after: body[k] },
      });
    }
    return NextResponse.json({ data: await read(), message: "Settings saved" });
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || "Internal Server Error" }, { status: 500 });
  }
}
