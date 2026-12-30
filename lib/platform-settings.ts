// Every platform setting an admin can change from Platform settings
// (/super-admin/settings): its key, label, plain description, type and
// default. Shared by the server (validation, enforcement) and the console
// screen. Values live in the PlatformSetting store
// (server/lib/platformSettings.ts); a key that was never saved reads as its
// default here, so nothing needs seeding.

export type SettingTab = "switches" | "app" | "legal" | "company";

export type LegalDocValue = {
  /** A short label for this version, e.g. "2026.2". */
  version: string;
  /** YYYY-MM-DD, or "" when not recorded. */
  effective_date: string;
  note: string;
};

export type LegalDocKey = "legal.terms" | "legal.terms_of_service" | "legal.privacy";

export type LegalHistoryEntry = {
  doc: LegalDocKey;
  version: string;
  effective_date: string;
  note: string;
  published_by: string;
  published_by_name: string;
  /** ISO time. */
  published_at: string;
};

export type BannerTone = "info" | "warning";

/** The value type of every setting key. */
export type SettingValues = {
  "registrations.business_open": boolean;
  "reviews.open": boolean;
  "site.banner": string;
  "site.banner_tone": BannerTone;
  "app.min_version_ios": string;
  "app.min_version_android": string;
  "app.maintenance_message": string;
  "legal.terms": LegalDocValue;
  "legal.terms_of_service": LegalDocValue;
  "legal.privacy": LegalDocValue;
  "company.legal_name": string;
  "company.abn": string;
  "company.gst_registered": boolean;
  "company.address": string;
  "company.support_email": string;
};

export type SettingKey = keyof SettingValues;

export type SettingType = "boolean" | "text" | "longtext" | "choice" | "semver" | "email" | "abn" | "legal_doc";

export type SettingDef<K extends SettingKey = SettingKey> = {
  key: K;
  tab: SettingTab;
  label: string;
  description: string;
  type: SettingType;
  default: SettingValues[K];
  /** Longest text allowed (text, longtext). */
  max?: number;
  /** For "choice". */
  options?: { value: string; label: string }[];
};

const EMPTY_DOC: LegalDocValue = { version: "", effective_date: "", note: "" };

const def = <K extends SettingKey>(d: SettingDef<K>) => d;

export const SETTINGS = [
  def({
    key: "registrations.business_open",
    tab: "switches",
    label: "New business registrations",
    description: "When off, nobody can add a new business on the website or in the app. Existing businesses are not affected.",
    type: "boolean",
    default: true,
  }),
  def({
    key: "reviews.open",
    tab: "switches",
    label: "New reviews",
    description: "When off, customers can’t post new reviews. Existing reviews stay visible.",
    type: "boolean",
    default: true,
  }),
  def({
    key: "site.banner",
    tab: "switches",
    label: "Website banner message",
    description: "A short message shown in a slim banner at the top of the public website. Leave empty for no banner.",
    type: "text",
    default: "",
    max: 160,
  }),
  def({
    key: "site.banner_tone",
    tab: "switches",
    label: "Banner style",
    description: "Information is blue. Warning is amber, for outages and urgent notices.",
    type: "choice",
    default: "info",
    options: [
      { value: "info", label: "Information" },
      { value: "warning", label: "Warning" },
    ],
  }),
  def({
    key: "app.min_version_ios",
    tab: "app",
    label: "Minimum iPhone app version",
    description: "The oldest iPhone app version that should keep working, such as 1.4.0. Leave empty for no minimum.",
    type: "semver",
    default: "",
  }),
  def({
    key: "app.min_version_android",
    tab: "app",
    label: "Minimum Android app version",
    description: "The oldest Android app version that should keep working, such as 1.4.0. Leave empty for no minimum.",
    type: "semver",
    default: "",
  }),
  def({
    key: "app.maintenance_message",
    tab: "app",
    label: "App maintenance message",
    description: "A message for the app to show while WHA is under maintenance. Leave empty when there is none.",
    type: "text",
    default: "",
    max: 200,
  }),
  def({
    key: "legal.terms",
    tab: "legal",
    label: "Terms and Conditions",
    description: "The version and effective date of the Terms and Conditions page (/terms-and-conditions).",
    type: "legal_doc",
    default: EMPTY_DOC,
  }),
  def({
    key: "legal.terms_of_service",
    tab: "legal",
    label: "Terms of Service",
    description: "The version and effective date of the Terms of Service page (/terms-of-service).",
    type: "legal_doc",
    default: EMPTY_DOC,
  }),
  def({
    key: "legal.privacy",
    tab: "legal",
    label: "Privacy Policy",
    description: "The version and effective date of the Privacy Policy page (/privacy-policy).",
    type: "legal_doc",
    default: EMPTY_DOC,
  }),
  def({
    key: "company.legal_name",
    tab: "company",
    label: "Legal name",
    description: "The company’s registered name, shown as the supplier on invoices for WHA fees.",
    type: "text",
    default: "",
    max: 120,
  }),
  def({
    key: "company.abn",
    tab: "company",
    label: "ABN",
    description: "The company’s 11-digit Australian Business Number, shown on invoices.",
    type: "abn",
    default: "",
  }),
  def({
    key: "company.gst_registered",
    tab: "company",
    label: "Registered for GST",
    description: "When on, invoices for WHA fees are tax invoices and show the GST included (one eleventh of the total). When off, they show no GST.",
    type: "boolean",
    default: false,
  }),
  def({
    key: "company.address",
    tab: "company",
    label: "Business address",
    description: "The company’s address, shown on invoices.",
    type: "longtext",
    default: "",
    max: 300,
  }),
  def({
    key: "company.support_email",
    tab: "company",
    label: "Support email",
    description: "Where businesses can ask about an invoice. Shown on invoices.",
    type: "email",
    default: "",
    max: 120,
  }),
] as const satisfies readonly SettingDef[];

export const SETTING_KEYS = SETTINGS.map((s) => s.key) as SettingKey[];

export const SETTING_DEFAULTS = Object.fromEntries(SETTINGS.map((s) => [s.key, s.default])) as SettingValues;

export const LEGAL_DOC_KEYS: LegalDocKey[] = ["legal.terms", "legal.terms_of_service", "legal.privacy"];

/**
 * The effective date written into each legal page's code. The page shows it
 * until a version is published from Platform settings → Legal.
 */
export const LEGAL_BUILT_IN_DATE: Record<LegalDocKey, string> = {
  "legal.terms": "2026-08-05",
  "legal.terms_of_service": "2026-08-05",
  "legal.privacy": "2026-08-05",
};

/** Past versions of the legal documents, newest first. Written by the server only. */
export const LEGAL_HISTORY_KEY = "legal.history";
export const LEGAL_HISTORY_MAX = 60;

export function settingDef(key: string): SettingDef | undefined {
  return (SETTINGS as readonly SettingDef[]).find((s) => s.key === key);
}

/** True for a valid ABN: 11 digits that pass the ATO's checksum. Spaces are ignored. */
export function isValidAbn(value: string): boolean {
  const digits = value.replace(/\s+/g, "");
  if (!/^\d{11}$/.test(digits)) return false;
  const weights = [10, 1, 3, 5, 7, 9, 11, 13, 15, 17, 19];
  let sum = 0;
  for (let i = 0; i < 11; i++) sum += (Number(digits[i]) - (i === 0 ? 1 : 0)) * weights[i];
  return sum % 89 === 0;
}

/** "51824753556" → "51 824 753 556". Anything else is returned as it is. */
export function formatAbn(value: string | null | undefined): string {
  const digits = (value ?? "").replace(/\s+/g, "");
  return /^\d{11}$/.test(digits) ? `${digits.slice(0, 2)} ${digits.slice(2, 5)} ${digits.slice(5, 8)} ${digits.slice(8)}` : (value ?? "");
}

const SEMVER = /^\d{1,4}\.\d{1,4}\.\d{1,4}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const YMD = /^\d{4}-\d{2}-\d{2}$/;

export function isRealDate(ymd: string): boolean {
  if (!YMD.test(ymd)) return false;
  const [y, m, d] = ymd.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}

/** "2026-08-05" → "5 August 2026" (the form the legal pages use). */
export function longDate(ymd: string): string {
  if (!isRealDate(ymd)) return ymd;
  const [y, m, d] = ymd.split("-").map(Number);
  const months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  return `${d} ${months[m - 1]} ${y}`;
}

export type Checked = { ok: true; value: unknown } | { ok: false; message: string };

/**
 * Checks and tidies one setting value. The same rules run in the console
 * screen (before saving) and on the server (always).
 */
export function checkSetting(key: string, raw: unknown): Checked {
  const d = settingDef(key);
  if (!d) return { ok: false, message: `“${key}” is not a setting` };
  const bad = (message: string): Checked => ({ ok: false, message: `${d.label}: ${message}` });

  switch (d.type) {
    case "boolean":
      return typeof raw === "boolean" ? { ok: true, value: raw } : bad("must be on or off");
    case "choice":
      return typeof raw === "string" && (d.options ?? []).some((o) => o.value === raw) ? { ok: true, value: raw } : bad("pick one of the choices");
    case "text":
    case "longtext": {
      if (typeof raw !== "string") return bad("must be text");
      const value = d.type === "text" ? raw.replace(/\s+/g, " ").trim() : raw.trim();
      if (d.max && value.length > d.max) return bad(`keep it to ${d.max} characters`);
      return { ok: true, value };
    }
    case "semver": {
      if (typeof raw !== "string") return bad("must be text");
      const value = raw.trim();
      if (value && !SEMVER.test(value)) return bad("use three numbers, such as 1.4.0");
      return { ok: true, value };
    }
    case "email": {
      if (typeof raw !== "string") return bad("must be text");
      const value = raw.trim().toLowerCase();
      if (value && (!EMAIL.test(value) || value.length > (d.max ?? 120))) return bad("enter a valid email address");
      return { ok: true, value };
    }
    case "abn": {
      if (typeof raw !== "string") return bad("must be text");
      const value = raw.replace(/\s+/g, "");
      if (value && !isValidAbn(value)) return bad("enter a valid 11-digit ABN");
      return { ok: true, value };
    }
    case "legal_doc": {
      if (!raw || typeof raw !== "object" || Array.isArray(raw)) return bad("send version, effective_date and note");
      const o = raw as Record<string, unknown>;
      const version = typeof o.version === "string" ? o.version.trim() : "";
      const effective_date = typeof o.effective_date === "string" ? o.effective_date.trim() : "";
      const note = typeof o.note === "string" ? o.note.trim() : "";
      if (!version || version.length > 30) return bad("give a version label of up to 30 characters");
      if (!isRealDate(effective_date)) return bad("give the effective date");
      if (note.length > 300) return bad("keep the note to 300 characters");
      return { ok: true, value: { version, effective_date, note } satisfies LegalDocValue };
    }
  }
}

/** Compares two `major.minor.patch` versions: negative when a is older than b. */
export function compareVersions(a: string, b: string): number {
  const pa = a.split(".").map(Number);
  const pb = b.split(".").map(Number);
  for (let i = 0; i < 3; i++) {
    const diff = (pa[i] || 0) - (pb[i] || 0);
    if (diff) return diff;
  }
  return 0;
}
