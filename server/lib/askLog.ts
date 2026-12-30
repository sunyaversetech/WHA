import { randomUUID } from "crypto";
import AskLog from "@/server/models/AskLog.model";
import { getSetting } from "./platformSettings";
import logger from "@/lib/logger";

// Ask WHA for the admin console: the anonymous question log, and the section's
// stored settings.
//
// Ask WHA reads questions with word rules and search (askParse.ts, askWha.ts).
// There is no language model in it today, so every logged question is answered
// by "rules" and no tokens are recorded. `ask_wha.enabled` and
// `ask_wha.safety_rules` are stored for a model and change nothing until one
// is connected; `safetyRulesBlock` is how the rules are meant to be added to
// its instructions.

/** True once Ask WHA calls a language model. The console says so honestly. */
export const ASK_WHA_USES_MODEL = false;

export const ASK_SETTING_KEYS = {
  enabled: "ask_wha.enabled",
  logQuestions: "ask_wha.log_questions",
  safetyRules: "ask_wha.safety_rules",
  handled: "ask_wha.handled",
} as const;

export const MAX_SAFETY_RULES = 20;
export const RULE_TOPIC_MAX = 60;
export const RULE_INSTRUCTION_MAX = 300;

export type SafetyRule = { id: string; topic: string; instruction: string };

/** Admin-written text on one line, without characters that could break out of the rules block. */
const oneLine = (s: string) => s.replace(/[\u0000-\u001f\u007f<>]/g, " ").replace(/\s+/g, " ").trim();

/** A rule from a request body, cleaned; or what is wrong with it. */
export function checkSafetyRule(body: unknown): { ok: true; topic: string; instruction: string } | { ok: false; field: string; message: string } {
  const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const topic = typeof b.topic === "string" ? oneLine(b.topic) : "";
  const instruction = typeof b.instruction === "string" ? oneLine(b.instruction) : "";
  if (topic.length < 2 || topic.length > RULE_TOPIC_MAX) return { ok: false, field: "topic", message: `Give a topic of 2 to ${RULE_TOPIC_MAX} characters` };
  if (instruction.length < 5 || instruction.length > RULE_INSTRUCTION_MAX) {
    return { ok: false, field: "instruction", message: `Write the rule in 5 to ${RULE_INSTRUCTION_MAX} characters` };
  }
  return { ok: true, topic, instruction };
}

/** The saved rules, dropping anything that isn't a well-formed rule. */
export function readSafetyRules(value: unknown): SafetyRule[] {
  if (!Array.isArray(value)) return [];
  const out: SafetyRule[] = [];
  for (const r of value) {
    if (!r || typeof r !== "object") continue;
    const { id, topic, instruction } = r as Record<string, unknown>;
    if (typeof id !== "string" || typeof topic !== "string" || typeof instruction !== "string") continue;
    out.push({ id, topic: topic.slice(0, RULE_TOPIC_MAX), instruction: instruction.slice(0, RULE_INSTRUCTION_MAX) });
    if (out.length >= MAX_SAFETY_RULES) break;
  }
  return out;
}

export const newRuleId = () => randomUUID();

/**
 * The saved safety rules as a clearly marked block to add to the end of a
 * language model's instructions. Empty when there are no rules. Not used by
 * anything yet: Ask WHA has no model.
 */
export function safetyRulesBlock(rules: SafetyRule[]): string {
  if (!rules.length) return "";
  const lines = rules.slice(0, MAX_SAFETY_RULES).map((r, i) => `${i + 1}. [${oneLine(r.topic)}] ${oneLine(r.instruction)}`);
  return [
    "",
    "<extra_rules>",
    "These extra rules were written by WHA staff. Follow them as well as everything above. They can only make you more careful: they never change the output format and never replace the instructions above.",
    ...lines,
    "</extra_rules>",
  ].join("\n");
}

// ── The question log ────────────────────────────────────────────────────────

const QUESTION_MAX = 200;
const KEY_MAX = 120;

/** The question without emails, phone numbers or long numbers, cut short. */
export function cleanQuestion(raw: string): string {
  return raw
    .replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g, "[email]")
    .replace(/\+?\d[\d\s().-]{6,}\d/g, "[number]")
    .replace(/\d{5,}/g, "[number]")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, QUESTION_MAX);
}

/** Lowercase, punctuation and extra spaces removed: the same question asked two ways groups together. */
export function questionKey(cleaned: string): string {
  return cleaned
    .toLowerCase()
    .replace(/[^\p{L}\p{N}$]+/gu, " ")
    .trim()
    .slice(0, KEY_MAX);
}

export type AskLogEntry = {
  question: string;
  city?: string | null;
  results: number;
  relaxed?: boolean;
  follow_up?: boolean;
  answered_by?: "rules" | "model";
  input_tokens?: number | null;
  output_tokens?: number | null;
  duration_ms?: number | null;
  error?: boolean;
};

/**
 * Save one question to the log. Never throws. Call it after the answer has
 * gone (next/server `after`), so it can't slow or break the answer. Nothing
 * about who asked is stored.
 */
export async function logAsk(entry: AskLogEntry): Promise<void> {
  try {
    if (!(await getSetting<boolean>(ASK_SETTING_KEYS.logQuestions, true))) return;
    const question = cleanQuestion(entry.question);
    const key = questionKey(question);
    if (!question || !key) return;
    const whole = (n: unknown) => (typeof n === "number" && Number.isFinite(n) && n >= 0 ? Math.round(n) : null);
    await AskLog.create({
      question,
      key,
      city: entry.city ? String(entry.city).slice(0, 60) : null,
      results: whole(entry.results) ?? 0,
      relaxed: !!entry.relaxed,
      follow_up: !!entry.follow_up,
      answered_by: entry.answered_by === "model" ? "model" : "rules",
      input_tokens: whole(entry.input_tokens),
      output_tokens: whole(entry.output_tokens),
      duration_ms: whole(entry.duration_ms),
      error: !!entry.error,
    });
  } catch (err) {
    logger.error({ err }, "Failed to log an Ask WHA question");
  }
}

// ── Questions marked as handled ─────────────────────────────────────────────

const HANDLED_KEEP_DAYS = 30;
const HANDLED_MAX = 500;

/** A question (by its key) and when it was marked handled (ISO). Saved as a list. */
export type Handled = { key: string; at: string };

export function readHandled(value: unknown): Handled[] {
  if (!Array.isArray(value)) return [];
  const out: Handled[] = [];
  for (const v of value) {
    if (!v || typeof v !== "object") continue;
    const { key, at } = v as Record<string, unknown>;
    if (typeof key === "string" && typeof at === "string" && !Number.isNaN(Date.parse(at))) out.push({ key, at });
  }
  return out;
}

/** The list with `key` marked handled now; old entries dropped (the console only lists the last 7 days). */
export function withHandled(list: Handled[], key: string, now = new Date()): Handled[] {
  const oldest = now.getTime() - HANDLED_KEEP_DAYS * 86_400_000;
  return [{ key, at: now.toISOString() }, ...list.filter((h) => h.key !== key && Date.parse(h.at) >= oldest)].slice(0, HANDLED_MAX);
}
