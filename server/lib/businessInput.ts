import mongoose from "mongoose";
import User from "@/server/models/Auth.model";
import Business, { BOOKING_MODELS, BUSINESS_MODES, PAUSE_KINDS } from "@/server/models/Business.model";
import type { MemberRole } from "@/server/models/BusinessMember.model";
import { generateSlug } from "./slug";
import { escapeRegex, isValidAbn, sydneyDay } from "./businessSetup";

// Validation for the mobile business routes. Body keys are the API's names
// (`name`, `phone`, `address`, …); results are Business field paths ready for
// writeBusiness().

export type InputError = { ok: false; status: number; code: string; message: string; field?: string };
export type Parsed = { ok: true; set: Record<string, unknown> };

const bad = (field: string, message: string, code = "INVALID_FIELD"): InputError => ({
  ok: false,
  status: 400,
  code,
  message,
  field,
});

const isText = (v: unknown, max: number, min = 0): v is string =>
  typeof v === "string" && v.trim().length >= min && v.trim().length <= max;
const isInt = (v: unknown, min: number, max: number): v is number =>
  typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;
const isEmail = (v: unknown): v is string => typeof v === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());
const isLat = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= -90 && v <= 90;
const isLng = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= -180 && v <= 180;

function webUrl(v: unknown): string | null {
  if (typeof v !== "string" || v.trim().length > 300) return null;
  const raw = v.trim();
  try {
    const u = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : null;
  } catch {
    return null;
  }
}

function parseCategories(v: unknown): string[] | null {
  if (!Array.isArray(v) || v.length < 1 || v.length > 5) return null;
  const out = v.map((c) => (typeof c === "string" ? c.trim() : ""));
  if (out.some((c) => c.length < 1 || c.length > 40)) return null;
  return [...new Set(out)];
}

/** A business name taken by another business or legacy business account (any case). */
export async function businessNameTaken(name: string, exceptId?: string): Promise<boolean> {
  const exact = { $regex: `^${escapeRegex(name.trim())}$`, $options: "i" };
  const not = exceptId ? { _id: { $ne: new mongoose.Types.ObjectId(exceptId) } } : {};
  return !!(
    (await Business.exists({ business_name: exact, ...not })) ||
    (await User.exists({ business_name: exact, ...not }))
  );
}

/** The public URL slug for a name, or null when another business already has it. */
export async function freeSlugFor(name: string, exceptId?: string): Promise<string | null> {
  const slug = generateSlug(name);
  if (!slug) return null;
  const not = exceptId ? { _id: { $ne: new mongoose.Types.ObjectId(exceptId) } } : {};
  const taken =
    (await Business.exists({ slug, ...not })) || (await User.exists({ category: "business", slug, ...not }));
  return taken ? null : slug;
}

// ---------------------------------------------------------------------------
// Create
// ---------------------------------------------------------------------------

/**
 * POST /businesses body: { name, mode, address?, city?, latitude?, longitude?, categories }.
 * A venue needs an address; a mobile business needs the city it works in.
 */
export async function parseCreate(body: any): Promise<Parsed | InputError> {
  if (!body || typeof body !== "object") return bad("body", "Invalid request body");
  if (!isText(body.name, 80, 2)) return bad("name", "Business name must be 2 to 80 characters");
  const name = body.name.trim();
  const mode = body.mode ?? "venue";
  if (!BUSINESS_MODES.includes(mode)) return bad("mode", 'mode must be "venue" or "mobile"');
  const categories = parseCategories(body.categories);
  if (!categories) return bad("categories", "Pick 1 to 5 categories (each up to 40 characters)");

  const set: Record<string, unknown> = { business_name: name, mode, categories, business_category: categories[0] };
  if (mode === "venue") {
    if (!isText(body.address, 200, 3)) return bad("address", "Business address is required");
    set.location = body.address.trim();
    if (body.city !== undefined) {
      if (!isText(body.city, 60, 1)) return bad("city", "city must be text");
      set.city = set.city_name = body.city.trim();
    }
  } else {
    if (!isText(body.city, 60, 1)) return bad("city", "The city you work in is required");
    set.city = set.city_name = body.city.trim();
    set["service_area.base_city"] = body.city.trim();
  }
  const geo = parseLatLng(body);
  if (geo && !geo.ok) return geo;
  if (geo) Object.assign(set, geo.set);

  if (await businessNameTaken(name)) {
    return { ok: false, status: 409, code: "NAME_TAKEN", message: "A business with this name already exists", field: "name" };
  }
  const slug = await freeSlugFor(name);
  if (!slug) {
    return { ok: false, status: 409, code: "NAME_TAKEN", message: "A business with a very similar name already exists", field: "name" };
  }
  set.slug = slug;
  return { ok: true, set };
}

function parseLatLng(body: any): Parsed | InputError | null {
  const hasLat = body.latitude !== undefined && body.latitude !== null;
  const hasLng = body.longitude !== undefined && body.longitude !== null;
  if (!hasLat && !hasLng) return null;
  if (!isLat(body.latitude) || !isLng(body.longitude)) {
    return bad("latitude", "latitude and longitude must be sent together as numbers");
  }
  return {
    ok: true,
    set: {
      latitude: body.latitude,
      longitude: body.longitude,
      // Updates skip the save hook, so the GeoJSON point is set here.
      geo: { type: "Point", coordinates: [body.longitude, body.latitude] },
    },
  };
}

// ---------------------------------------------------------------------------
// Update
// ---------------------------------------------------------------------------

const PATCH_KEYS = new Set([
  "name", "about", "phone", "email", "website", "instagram", "abn", "address", "parking_note",
  "city", "base_city", "latitude", "longitude", "categories", "mode", "booking_model",
  "booking_link", "booking_rules", "cancellation_policy", "service_area", "gst_registered",
  "pause", "payout_schedule",
]);

const SLOT_STEPS = [5, 10, 15, 20, 30, 60];

/** PATCH /businesses/:id body → Business field paths. Owner-only keys are refused for admins. */
export async function parsePatch(body: any, current: any, role: MemberRole): Promise<Parsed | InputError> {
  if (!body || typeof body !== "object" || Array.isArray(body)) return bad("body", "Invalid request body");
  const unknown = Object.keys(body).filter((k) => !PATCH_KEYS.has(k));
  if (unknown.length) return bad(unknown[0], `Unknown field: ${unknown.join(", ")}`, "UNKNOWN_FIELD");
  const set: Record<string, unknown> = {};
  const id = String(current._id);

  if (body.name !== undefined) {
    if (!isText(body.name, 80, 2)) return bad("name", "Business name must be 2 to 80 characters");
    const name = body.name.trim();
    if (name !== current.business_name) {
      if (await businessNameTaken(name, id)) {
        return { ok: false, status: 409, code: "NAME_TAKEN", message: "A business with this name already exists", field: "name" };
      }
      set.business_name = name;
      // The public URL only follows the name until the business has been public.
      if (current.status === "draft") {
        const slug = await freeSlugFor(name, id);
        if (!slug) return { ok: false, status: 409, code: "NAME_TAKEN", message: "A business with a very similar name already exists", field: "name" };
        set.slug = slug;
      }
    }
  }
  const text: [string, string, number][] = [
    ["about", "about", 1000],
    ["phone", "phone_number", 30],
    ["instagram", "instagram", 60],
    ["address", "location", 200],
    ["parking_note", "parking_note", 200],
  ];
  for (const [key, path, max] of text) {
    if (body[key] === undefined) continue;
    if (!isText(body[key], max)) return bad(key, `${key} must be text up to ${max} characters`);
    set[path] = body[key].trim();
  }
  if (body.email !== undefined) {
    if (!isEmail(body.email)) return bad("email", "Enter a valid email address");
    set.email = body.email.trim().toLowerCase();
  }
  if (body.website !== undefined) {
    if (body.website === "" || body.website === null) set.website = "";
    else {
      const url = webUrl(body.website);
      if (!url) return bad("website", "Enter a valid website address");
      set.website = url;
    }
  }
  if (body.abn !== undefined) {
    if (body.abn === "" || body.abn === null) set.abn_number = "";
    else if (!isValidAbn(body.abn)) return bad("abn", "Enter a valid 11-digit ABN", "INVALID_ABN");
    else set.abn_number = String(body.abn).replace(/\s+/g, "");
  }
  if (body.city !== undefined) {
    if (!isText(body.city, 60, 1)) return bad("city", "city must be text");
    set.city = set.city_name = body.city.trim();
  }
  if (body.base_city !== undefined) {
    if (!isText(body.base_city, 60, 1)) return bad("base_city", "base_city must be text");
    set["service_area.base_city"] = body.base_city.trim();
  }
  const geo = parseLatLng(body);
  if (geo && !geo.ok) return geo;
  if (geo) Object.assign(set, geo.set);
  if (body.categories !== undefined) {
    const categories = parseCategories(body.categories);
    if (!categories) return bad("categories", "Pick 1 to 5 categories (each up to 40 characters)");
    set.categories = categories;
    set.business_category = categories[0];
  }
  if (body.mode !== undefined) {
    if (!BUSINESS_MODES.includes(body.mode)) return bad("mode", 'mode must be "venue" or "mobile"');
    set.mode = body.mode;
  }
  if (body.booking_model !== undefined) {
    if (!BOOKING_MODELS.includes(body.booking_model)) return bad("booking_model", 'booking_model must be "book" or "listed"');
    set.booking_model = body.booking_model;
  }
  if (body.booking_link !== undefined) {
    if (body.booking_link === "" || body.booking_link === null) set.booking_link = "";
    else {
      const url = webUrl(body.booking_link);
      if (!url) return bad("booking_link", "Enter a valid booking link");
      set.booking_link = url;
    }
  }
  if (body.booking_rules !== undefined) {
    const r = body.booking_rules;
    if (!r || typeof r !== "object") return bad("booking_rules", "booking_rules must be an object");
    const checks: [string, (v: unknown) => boolean, string][] = [
      ["min_notice_minutes", (v) => isInt(v, 0, 10080), "0 to 10080 minutes"],
      ["book_ahead_days", (v) => v === null || isInt(v, 1, 365), "1 to 365 days, or null for no limit"],
      ["slot_interval_minutes", (v) => typeof v === "number" && SLOT_STEPS.includes(v), SLOT_STEPS.join(", ")],
      ["auto_confirm", (v) => typeof v === "boolean", "true or false"],
      ["customers_pick_member", (v) => typeof v === "boolean", "true or false"],
      ["walk_ins_welcome", (v) => typeof v === "boolean", "true or false"],
    ];
    for (const [k, valid, hint] of checks) {
      if (r[k] === undefined) continue;
      if (!valid(r[k])) return bad(`booking_rules.${k}`, `booking_rules.${k} must be ${hint}`);
      set[`booking_rules.${k}`] = r[k];
    }
  }
  if (body.cancellation_policy !== undefined) {
    const c = body.cancellation_policy;
    if (!c || typeof c !== "object") return bad("cancellation_policy", "cancellation_policy must be an object");
    const checks: [string, (v: unknown) => boolean, string][] = [
      ["free_until_hours", (v) => isInt(v, 0, 168), "0 to 168 hours"],
      ["late_fee_percent", (v) => isInt(v, 0, 100), "0 to 100"],
      ["no_show_fee_percent", (v) => isInt(v, 0, 100), "0 to 100"],
      ["text", (v) => isText(v, 1000), "text up to 1000 characters"],
    ];
    for (const [k, valid, hint] of checks) {
      if (c[k] === undefined) continue;
      if (!valid(c[k])) return bad(`cancellation_policy.${k}`, `cancellation_policy.${k} must be ${hint}`);
      set[`cancellation_policy.${k}`] = typeof c[k] === "string" ? c[k].trim() : c[k];
    }
  }
  if (body.service_area !== undefined) {
    const a = body.service_area;
    if (!a || typeof a !== "object") return bad("service_area", "service_area must be an object");
    if (a.travel_radius_km !== undefined) {
      if (a.travel_radius_km !== null && !isInt(a.travel_radius_km, 1, 200)) {
        return bad("service_area.travel_radius_km", "travel_radius_km must be 1 to 200, or null for the whole city");
      }
      set["service_area.travel_radius_km"] = a.travel_radius_km;
    }
    if (a.travel_fee !== undefined) {
      const f = a.travel_fee;
      if (!f || !["free", "flat", "per_km"].includes(f.kind) || (f.amount !== undefined && !(typeof f.amount === "number" && f.amount >= 0 && f.amount <= 1000))) {
        return bad("service_area.travel_fee", 'travel_fee must be { kind: "free" | "flat" | "per_km", amount: 0 to 1000 }');
      }
      set["service_area.travel_fee"] = { kind: f.kind, amount: f.kind === "free" ? 0 : f.amount ?? 0 };
    }
  }
  if (body.gst_registered !== undefined) {
    if (typeof body.gst_registered !== "boolean") return bad("gst_registered", "gst_registered must be true or false");
    set.gst_registered = body.gst_registered;
  }
  if (body.pause !== undefined) {
    const p = parsePause(body.pause);
    if (!p.ok) return p;
    Object.assign(set, p.set);
  }
  if (body.payout_schedule !== undefined) {
    if (role !== "owner") return { ok: false, status: 403, code: "ROLE_NOT_ALLOWED", message: "Only the owner can change payouts", field: "payout_schedule" };
    if (!["daily", "weekly", "monthly"].includes(body.payout_schedule)) {
      return bad("payout_schedule", 'payout_schedule must be "daily", "weekly" or "monthly"');
    }
    set["payouts.schedule"] = body.payout_schedule;
  }
  if (!Object.keys(set).length) return bad("body", "Nothing to update", "NOTHING_TO_UPDATE");
  return { ok: true, set };
}

/**
 * pause: null resumes bookings. { kind: "today" | "tomorrow" } pauses that
 * day (Sydney time unless from/to are sent); "custom" needs from and to;
 * "indef" pauses from now until resumed.
 */
function parsePause(p: any): Parsed | InputError {
  if (p === null) return { ok: true, set: { "pause.kind": null, "pause.from": null, "pause.to": null } };
  if (!p || typeof p !== "object" || !PAUSE_KINDS.includes(p.kind)) {
    return bad("pause", 'pause.kind must be "today", "tomorrow", "custom" or "indef", or pause null to resume');
  }
  const date = (v: unknown) => {
    if (v === undefined || v === null) return null;
    const d = new Date(v as string);
    return Number.isNaN(d.getTime()) ? undefined : d;
  };
  let from = date(p.from);
  let to = date(p.to);
  if (from === undefined || to === undefined) return bad("pause", "pause.from and pause.to must be dates");
  const now = new Date();
  if (p.kind === "today" || p.kind === "tomorrow") {
    const day = sydneyDay(p.kind === "today" ? 0 : 1, now);
    from = from ?? (p.kind === "today" ? now : day.from);
    to = to ?? day.to;
  } else if (p.kind === "custom") {
    if (!from || !to) return bad("pause", "A custom pause needs from and to");
  } else {
    from = from ?? now;
    to = null;
  }
  if (to && from && to <= from) return bad("pause", "pause.to must be after pause.from");
  if (to && to <= now) return bad("pause", "pause.to must be in the future");
  return { ok: true, set: { "pause.kind": p.kind, "pause.from": from, "pause.to": to } };
}

/**
 * A duplicate-key error from saving a business, as the app's error: a clash
 * on the name is NAME_TAKEN; any other unique index (for example an old one
 * left in the database) is named, so it isn't mistaken for a taken name.
 */
export function businessDuplicateError(err: any): { status: number; code: string; message: string; field?: string } | null {
  if (err?.code !== 11000) return null;
  const keys = Object.keys(err.keyPattern ?? err.keyValue ?? {});
  if (keys.includes("business_name") || /business_name/.test(String(err.message))) {
    return { status: 409, code: "NAME_TAKEN", message: "A business with this name already exists", field: "name" };
  }
  const index = keys.length ? keys.join(", ") : String(err.message).match(/index: (\S+)/)?.[1] ?? "unknown";
  return {
    status: 500,
    code: "DATABASE_INDEX_CONFLICT",
    message: `The database refused this business because of a unique index on "${index}". If that index is left over from before (the old "owner" index), run scripts/migrate-businesses.js.`,
  };
}
