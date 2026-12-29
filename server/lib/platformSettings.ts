import PlatformSetting from "@/server/models/PlatformSetting.model";

// Platform settings: a small key → value store (PlatformSetting). A key that
// was never saved reads as the default the caller passes, so nothing needs
// seeding. Values are cached in this server instance for a short time; a
// change made here is seen at once, and by other instances within CACHE_MS.

const CACHE_MS = 30_000;
const cache = new Map<string, { at: number; value: unknown }>();

/** Callers must have connected to the database (connectToDb) first. */
export async function getSetting<T>(key: string, fallback: T): Promise<T> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return (hit.value ?? fallback) as T;
  const doc = await PlatformSetting.findOne({ key }).select("value").lean<{ value?: unknown }>();
  const value = doc?.value ?? null;
  cache.set(key, { at: Date.now(), value });
  return (value ?? fallback) as T;
}

/** Several keys at once: { key: value-or-fallback }. */
export async function getSettings<T extends Record<string, unknown>>(defaults: T): Promise<T> {
  const keys = Object.keys(defaults);
  const docs = await PlatformSetting.find({ key: { $in: keys } }).select("key value").lean<{ key: string; value?: unknown }[]>();
  const found = new Map(docs.map((d) => [d.key, d.value]));
  const out: Record<string, unknown> = {};
  for (const k of keys) {
    const value = found.get(k) ?? null;
    cache.set(k, { at: Date.now(), value });
    out[k] = value ?? defaults[k];
  }
  return out as T;
}

/** Save one setting; returns the value it had before (null if never set). */
export async function setSetting(key: string, value: unknown, adminId?: string | null): Promise<unknown> {
  const before = await PlatformSetting.findOneAndUpdate(
    { key },
    { $set: { value, updated_by: adminId ?? null } },
    { upsert: true, new: false },
  )
    .select("value")
    .lean<{ value?: unknown } | null>();
  cache.set(key, { at: Date.now(), value });
  return before?.value ?? null;
}
