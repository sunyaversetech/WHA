import { NextResponse } from "next/server";
import { connectToDb } from "@/lib/db";
import { requireSuperAdmin } from "@/server/lib/superAdminAuth";
import { recordAudit } from "@/server/lib/audit";
import { getSetting, getSettings, setSetting } from "@/server/lib/platformSettings";
import {
  LEGAL_DOC_KEYS,
  LEGAL_HISTORY_KEY,
  LEGAL_HISTORY_MAX,
  SETTING_DEFAULTS,
  checkSetting,
  settingDef,
  type LegalDocKey,
  type LegalDocValue,
  type LegalHistoryEntry,
  type SettingValues,
} from "@/lib/platform-settings";

// Platform settings for the admin console (super admins only).
// GET   → { data: { values, legal_history } }: every registered setting
//         (lib/platform-settings.ts), with its default when never saved.
// PATCH { values: { "<key>": <value>, … } } → the same shape plus `changed`.
//         Only registered keys are accepted; every value is checked; nothing
//         is saved unless all of them pass. Saving a legal document adds a
//         line to its history.

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

async function readAll() {
  const values = await getSettings<SettingValues>({ ...SETTING_DEFAULTS });
  const history = await getSetting<LegalHistoryEntry[]>(LEGAL_HISTORY_KEY, []);
  return { values, legal_history: Array.isArray(history) ? history : [] };
}

export async function GET() {
  try {
    const auth = await requireSuperAdmin({ superOnly: true });
    if (!auth.ok) return auth.response;
    await connectToDb();
    return NextResponse.json({ data: await readAll() });
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || "Internal Server Error" }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  try {
    const auth = await requireSuperAdmin({ superOnly: true });
    if (!auth.ok) return auth.response;

    const body = await req.json().catch(() => null);
    const input = body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>).values : null;
    if (!input || typeof input !== "object" || Array.isArray(input)) {
      return NextResponse.json({ error: "Send { values: { key: value } }" }, { status: 400 });
    }
    const entries = Object.entries(input as Record<string, unknown>);
    if (!entries.length) return NextResponse.json({ error: "Nothing to save" }, { status: 400 });

    // Check everything before saving anything.
    const clean: [string, unknown][] = [];
    for (const [key, raw] of entries) {
      if (!settingDef(key)) return NextResponse.json({ error: `“${key}” is not a setting`, field: key }, { status: 400 });
      const checked = checkSetting(key, raw);
      if (!checked.ok) return NextResponse.json({ error: checked.message, field: key }, { status: 400 });
      clean.push([key, checked.value]);
    }

    await connectToDb();
    const current = (await getSettings<SettingValues>({ ...SETTING_DEFAULTS })) as Record<string, unknown>;
    const changes = clean.filter(([key, value]) => !same(current[key], value));
    if (!changes.length) {
      return NextResponse.json({ data: { ...(await readAll()), changed: [] }, message: "Nothing changed" });
    }

    const before: Record<string, unknown> = {};
    const after: Record<string, unknown> = {};
    for (const [key, value] of changes) {
      before[key] = current[key];
      after[key] = value;
      await setSetting(key, value, auth.adminId);
    }

    // A new version of a legal document goes on the history, newest first.
    const published = changes.filter(([key]) => (LEGAL_DOC_KEYS as string[]).includes(key));
    if (published.length) {
      const now = new Date().toISOString();
      const old = await getSetting<LegalHistoryEntry[]>(LEGAL_HISTORY_KEY, []);
      const lines: LegalHistoryEntry[] = published.map(([key, value]) => ({
        doc: key as LegalDocKey,
        ...(value as LegalDocValue),
        published_by: auth.adminId,
        published_by_name: auth.name || auth.email,
        published_at: now,
      }));
      await setSetting(LEGAL_HISTORY_KEY, [...lines, ...(Array.isArray(old) ? old : [])].slice(0, LEGAL_HISTORY_MAX), auth.adminId);
    }

    const labels = changes.map(([key]) => settingDef(key)?.label ?? key);
    await recordAudit(auth, {
      area: "settings",
      action: published.length === changes.length ? "legal.publish" : "settings.update",
      target: { type: "setting", id: changes.length === 1 ? changes[0][0] : null, label: labels.join(", ") },
      summary: `Changed platform setting${changes.length === 1 ? "" : "s"}: ${labels.join(", ")}`,
      details: { before, after },
    });

    return NextResponse.json({ data: { ...(await readAll()), changed: changes.map(([key]) => key) }, message: "Saved" });
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || "Internal Server Error" }, { status: 500 });
  }
}
