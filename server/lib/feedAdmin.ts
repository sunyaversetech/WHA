import mongoose from "mongoose";
import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import Event from "@/server/models/Event.model";
import Business from "@/server/models/Business.model";
import { PLACEMENT_KINDS, PLACEMENT_TAGS } from "@/server/models/FeedPlacement.model";
import { COLLECTION_SORTS } from "@/server/models/FeedCollection.model";
import { isFeedCategory } from "./feedCategories";

// Input checks and views for the super-admin What's On routes
// (/api/super-admin/feed/placements and /collections).

export async function requireSuperAdmin(): Promise<{ userId: string } | { response: NextResponse }> {
  const session = await getServerSession(authOptions);
  if (!session || session.user.category !== "super-admin") {
    return { response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  }
  return { userId: String(session.user.id) };
}

export type Invalid = { field: string; message: string };
type Checked<T> = { ok: true; value: T } | { ok: false; error: Invalid };

const bad = (field: string, message: string) => ({ ok: false as const, error: { field, message } });

export function invalidResponse(e: Invalid, status = 400) {
  return NextResponse.json({ message: e.message, field: e.field }, { status });
}

function unknownField(body: Record<string, unknown>, allowed: string[]): Invalid | null {
  const extra = Object.keys(body).find((k) => !allowed.includes(k));
  return extra ? { field: extra, message: `Unknown field: ${extra}` } : null;
}

function cities(v: unknown): string[] | null {
  if (!Array.isArray(v) || v.length > 20) return null;
  const out: string[] = [];
  for (const c of v) {
    if (typeof c !== "string" || !c.trim() || c.length > 60) return null;
    const n = c.trim().toLowerCase().replace(/\s+/g, " ");
    if (!out.includes(n)) out.push(n);
  }
  return out;
}

function date(v: unknown): Date | null | undefined {
  if (v === null) return null;
  if (typeof v !== "string") return undefined;
  const d = new Date(v);
  return isNaN(d.getTime()) ? undefined : d;
}

async function itemExists(kind: string, id: string): Promise<boolean> {
  if (!mongoose.isValidObjectId(id)) return false;
  return kind === "event"
    ? !!(await Event.exists({ _id: id, archived: { $ne: true } }))
    : !!(await Business.exists({ _id: id }));
}

// ---------------------------------------------------------------------------
// Placements
// ---------------------------------------------------------------------------

const PLACEMENT_FIELDS = ["tag", "kind", "item_id", "pitch", "cities", "starts_at", "ends_at", "position", "active"];

/** Body of a new placement (`partial` false) or of a change to one (`current` is the stored placement). */
export async function checkPlacement(
  body: Record<string, unknown>,
  current: any | null,
): Promise<Checked<Record<string, unknown>>> {
  const unknown = unknownField(body, PLACEMENT_FIELDS);
  if (unknown) return { ok: false, error: unknown };
  const set: Record<string, unknown> = {};
  const has = (k: string) => body[k] !== undefined;
  if (!current || has("tag")) {
    if (!PLACEMENT_TAGS.includes(body.tag as any)) return bad("tag", `tag must be one of ${PLACEMENT_TAGS.join(", ")}`);
    set.tag = body.tag;
  }
  if (!current || has("kind")) {
    if (!PLACEMENT_KINDS.includes(body.kind as any)) return bad("kind", `kind must be one of ${PLACEMENT_KINDS.join(", ")}`);
    set.kind = body.kind;
  }
  if (!current || has("item_id")) {
    if (typeof body.item_id !== "string" || !mongoose.isValidObjectId(body.item_id)) return bad("item_id", "item_id must be an id");
    set.item_id = body.item_id;
  }
  if (!current || has("kind") || has("item_id")) {
    const kind = (set.kind ?? current?.kind) as string;
    const id = String(set.item_id ?? current?.item_id);
    if (!(await itemExists(kind, id))) return bad("item_id", kind === "event" ? "No such event" : "No such business");
  }
  if (has("pitch")) {
    if (typeof body.pitch !== "string" || body.pitch.length > 80) return bad("pitch", "pitch must be text of 80 characters at most");
    set.pitch = body.pitch.trim();
  }
  if (has("cities")) {
    const c = cities(body.cities);
    if (!c) return bad("cities", "cities must be a list of up to 20 city names");
    set.cities = c;
  }
  for (const k of ["starts_at", "ends_at"]) {
    if (has(k)) {
      const d = date(body[k]);
      if (d === undefined) return bad(k, `${k} must be a date (ISO 8601) or null`);
      set[k] = d;
    }
  }
  const starts = (set.starts_at !== undefined ? set.starts_at : current?.starts_at) as Date | null;
  const ends = (set.ends_at !== undefined ? set.ends_at : current?.ends_at) as Date | null;
  if (starts && ends && ends <= starts) return bad("ends_at", "ends_at must be after starts_at");
  if (has("position")) {
    if (!Number.isInteger(body.position) || Math.abs(body.position as number) > 10000) return bad("position", "position must be a whole number");
    set.position = body.position;
  }
  if (has("active")) {
    if (typeof body.active !== "boolean") return bad("active", "active must be true or false");
    set.active = body.active;
  }
  return { ok: true, value: set };
}

/** Placements with the title of what they point at (null when it is gone). */
export async function placementViews(rows: any[]) {
  const ids = (kind: string) => rows.filter((r) => r.kind === kind).map((r) => r.item_id);
  const [events, businesses] = await Promise.all([
    Event.find({ _id: { $in: ids("event") } }).select("title slug").lean<any[]>(),
    Business.find({ _id: { $in: ids("service") } }).select("business_name slug status").lean<any[]>(),
  ]);
  const title = new Map<string, { title: string; slug: string | null; status?: string }>([
    ...events.map((e) => [String(e._id), { title: e.title, slug: e.slug ?? null }] as const),
    ...businesses.map((b) => [String(b._id), { title: b.business_name, slug: b.slug ?? null, status: b.status }] as const),
  ]);
  return rows.map((r) => ({
    id: String(r._id),
    tag: r.tag,
    kind: r.kind,
    item_id: String(r.item_id),
    item: title.get(String(r.item_id)) ?? null,
    pitch: r.pitch ?? "",
    cities: r.cities ?? [],
    starts_at: r.starts_at ?? null,
    ends_at: r.ends_at ?? null,
    position: r.position ?? 0,
    active: !!r.active,
    created_at: r.createdAt ?? null,
    updated_at: r.updatedAt ?? null,
  }));
}

// ---------------------------------------------------------------------------
// Collections
// ---------------------------------------------------------------------------

const COLLECTION_FIELDS = [
  "key", "title", "subtitle", "image", "icon", "color", "kind", "rule", "items", "limit", "ranked", "cities", "position", "active",
];
const RULE_FIELDS = ["kinds", "categories", "free_only", "in_app_only", "sort"];
export const COLLECTION_KEY = /^[a-z0-9-]{2,40}$/;

export async function checkCollection(
  body: Record<string, unknown>,
  current: any | null,
): Promise<Checked<Record<string, unknown>>> {
  const unknown = unknownField(body, COLLECTION_FIELDS);
  if (unknown) return { ok: false, error: unknown };
  const set: Record<string, unknown> = {};
  const has = (k: string) => body[k] !== undefined;
  const text = (k: string, max: number, required: boolean) => {
    const v = body[k];
    if (typeof v !== "string" || v.length > max || (required && !v.trim())) return false;
    set[k] = v.trim();
    return true;
  };

  if (!current || has("key")) {
    if (typeof body.key !== "string" || !COLLECTION_KEY.test(body.key)) {
      return bad("key", "key must be 2 to 40 lower-case letters, digits or dashes");
    }
    set.key = body.key;
  }
  if ((!current || has("title")) && !text("title", 60, true)) return bad("title", "title is required (60 characters at most)");
  if (has("subtitle") && !text("subtitle", 120, false)) return bad("subtitle", "subtitle must be text of 120 characters at most");
  if (has("image")) {
    const v = body.image;
    if (v !== null && (typeof v !== "string" || v.length > 500 || !/^https:\/\/\S+$/.test(v))) {
      return bad("image", "image must be an https URL or null");
    }
    set.image = v;
  }
  for (const k of ["icon", "color"]) {
    if (has(k)) {
      const v = body[k];
      if (v !== null && (typeof v !== "string" || !/^[A-Za-z0-9#_-]{1,30}$/.test(v))) return bad(k, `${k} must be a short name or null`);
      set[k] = v;
    }
  }
  if (!current || has("kind")) {
    if (body.kind !== "rule" && body.kind !== "manual") return bad("kind", "kind must be rule or manual");
    set.kind = body.kind;
  }
  const kind = (set.kind ?? current?.kind) as "rule" | "manual";

  if (has("rule")) {
    const r = body.rule as Record<string, unknown>;
    if (!r || typeof r !== "object" || Array.isArray(r)) return bad("rule", "rule must be an object");
    const extra = Object.keys(r).find((k) => !RULE_FIELDS.includes(k));
    if (extra) return bad(`rule.${extra}`, `Unknown field: rule.${extra}`);
    const rule: Record<string, unknown> = {};
    if (r.kinds !== undefined) {
      if (!Array.isArray(r.kinds) || !r.kinds.length || r.kinds.some((k) => k !== "event" && k !== "service")) {
        return bad("rule.kinds", "rule.kinds must list event, service or both");
      }
      rule.kinds = [...new Set(r.kinds)];
    }
    if (r.categories !== undefined) {
      if (!Array.isArray(r.categories) || r.categories.some((c) => typeof c !== "string" || !isFeedCategory(c))) {
        return bad("rule.categories", "rule.categories must list category keys (see GET /api/mobile/v1/categories)");
      }
      rule.categories = [...new Set(r.categories)];
    }
    for (const k of ["free_only", "in_app_only"]) {
      if (r[k] !== undefined) {
        if (typeof r[k] !== "boolean") return bad(`rule.${k}`, `rule.${k} must be true or false`);
        rule[k] = r[k];
      }
    }
    if (r.sort !== undefined) {
      if (!COLLECTION_SORTS.includes(r.sort as any)) return bad("rule.sort", `rule.sort must be one of ${COLLECTION_SORTS.join(", ")}`);
      rule.sort = r.sort;
    }
    set.rule = rule;
  }
  if (has("items")) {
    const items = body.items;
    if (!Array.isArray(items) || items.length > 50) return bad("items", "items must be a list of up to 50 items");
    const clean: { kind: string; id: string; note: string }[] = [];
    for (const [i, it] of items.entries()) {
      const x = it as Record<string, unknown>;
      if (!x || (x.kind !== "event" && x.kind !== "service") || typeof x.id !== "string" || !mongoose.isValidObjectId(x.id)) {
        return bad(`items.${i}`, "Each item needs kind (event or service) and id");
      }
      if (x.note !== undefined && (typeof x.note !== "string" || x.note.length > 80)) return bad(`items.${i}.note`, "note must be text of 80 characters at most");
      if (!(await itemExists(x.kind, x.id))) return bad(`items.${i}`, x.kind === "event" ? "No such event" : "No such business");
      if (clean.some((c) => c.kind === x.kind && c.id === x.id)) continue;
      clean.push({ kind: x.kind, id: x.id, note: (x.note as string | undefined)?.trim() ?? "" });
    }
    set.items = clean;
  }
  if (kind === "rule" && has("items") && (set.items as unknown[]).length) return bad("items", "A rule collection has no hand-picked items");
  // Turning a hand-picked list into a rule drops the picks.
  if (current?.kind === "manual" && kind === "rule") set.items = [];
  if (kind === "manual" && has("rule")) return bad("rule", "A manual collection has no rule");
  if (has("limit")) {
    if (!Number.isInteger(body.limit) || (body.limit as number) < 1 || (body.limit as number) > 50) return bad("limit", "limit must be a whole number from 1 to 50");
    set.limit = body.limit;
  }
  for (const k of ["ranked", "active"]) {
    if (has(k)) {
      if (typeof body[k] !== "boolean") return bad(k, `${k} must be true or false`);
      set[k] = body[k];
    }
  }
  if (has("cities")) {
    const c = cities(body.cities);
    if (!c) return bad("cities", "cities must be a list of up to 20 city names");
    set.cities = c;
  }
  if (has("position")) {
    if (!Number.isInteger(body.position) || Math.abs(body.position as number) > 10000) return bad("position", "position must be a whole number");
    set.position = body.position;
  }
  return { ok: true, value: set };
}

export function collectionView(c: any) {
  return {
    id: String(c._id),
    key: c.key,
    title: c.title,
    subtitle: c.subtitle ?? "",
    image: c.image ?? null,
    icon: c.icon ?? null,
    color: c.color ?? null,
    kind: c.kind,
    rule: c.kind === "rule" ? c.rule ?? {} : null,
    items: c.kind === "manual" ? (c.items ?? []).map((i: any) => ({ kind: i.kind, id: String(i.id), note: i.note ?? "" })) : [],
    limit: c.limit ?? 20,
    ranked: !!c.ranked,
    cities: c.cities ?? [],
    position: c.position ?? 0,
    active: !!c.active,
    created_at: c.createdAt ?? null,
    updated_at: c.updatedAt ?? null,
  };
}
