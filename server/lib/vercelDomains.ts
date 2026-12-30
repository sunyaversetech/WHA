// Connecting a business's own domain to WHA's Vercel project, and working out
// the DNS records the business has to add. Needs VERCEL_API_TOKEN and
// VERCEL_PROJECT_ID (and VERCEL_TEAM_ID when the project belongs to a team).
// API reference: https://vercel.com/docs/rest-api/reference/endpoints/projects

const API = "https://api.vercel.com";

export class DomainsNotConfigured extends Error {
  constructor() {
    super("Custom domains aren't switched on for this server yet.");
  }
}

export class VercelApiError extends Error {
  status: number;
  code: string | null;
  constructor(status: number, code: string | null, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export const domainsConfigured = () => !!process.env.VERCEL_API_TOKEN && !!process.env.VERCEL_PROJECT_ID;

async function vercel<T>(method: string, path: string, body?: unknown, query: Record<string, string> = {}): Promise<T> {
  const token = process.env.VERCEL_API_TOKEN;
  const project = process.env.VERCEL_PROJECT_ID;
  if (!token || !project) throw new DomainsNotConfigured();
  const url = new URL(API + path.replace(":project", encodeURIComponent(project)));
  if (process.env.VERCEL_TEAM_ID) url.searchParams.set("teamId", process.env.VERCEL_TEAM_ID);
  for (const [k, v] of Object.entries(query)) url.searchParams.set(k, v.replace(":project", project));
  const res = await fetch(url, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  const json: any = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new VercelApiError(res.status, json?.error?.code ?? null, json?.error?.message ?? `Vercel answered ${res.status}`);
  }
  return json as T;
}

export type Verification = { type: string; domain: string; value: string; reason: string };

export type ProjectDomain = {
  name: string;
  apexName: string;
  verified: boolean;
  verification?: Verification[];
  redirect?: string | null;
};

export type DomainConfig = {
  misconfigured: boolean;
  configuredBy: string | null;
  recommendedIPv4?: { rank: number; value: string[] }[];
  recommendedCNAME?: { rank: number; value: string }[];
};

const enc = encodeURIComponent;

export const addProjectDomain = (name: string, redirectTo?: string) =>
  vercel<ProjectDomain>("POST", "/v10/projects/:project/domains", {
    name,
    ...(redirectTo ? { redirect: redirectTo, redirectStatusCode: 308 } : {}),
  });

export const getProjectDomain = (name: string) => vercel<ProjectDomain>("GET", `/v9/projects/:project/domains/${enc(name)}`);

export const verifyProjectDomain = (name: string) => vercel<ProjectDomain>("POST", `/v9/projects/:project/domains/${enc(name)}/verify`);

export const removeProjectDomain = (name: string) => vercel<unknown>("DELETE", `/v9/projects/:project/domains/${enc(name)}`);

export const getDomainConfig = (name: string) =>
  vercel<DomainConfig>("GET", `/v6/domains/${enc(name)}/config`, undefined, { projectIdOrName: ":project" });

export type DnsRecord = { type: "A" | "CNAME" | "TXT"; name: string; value: string; for: string };

const FALLBACK_IP = "76.76.21.21";
const FALLBACK_CNAME = "cname.vercel-dns.com";

/** "shop.example.com.au" under apex "example.com.au" → "shop"; the apex itself → "@". */
export function recordName(host: string, apex: string): string {
  if (host === apex) return "@";
  return host.endsWith(`.${apex}`) ? host.slice(0, -(apex.length + 1)) : host;
}

/** The records a business adds at its domain registrar for `domain` (and www when it's the apex). */
export function dnsRecords(domain: string, apex: string, config: DomainConfig | null, verification: Verification[] = []): DnsRecord[] {
  const ip = config?.recommendedIPv4?.sort((a, b) => a.rank - b.rank)[0]?.value?.[0] ?? FALLBACK_IP;
  const cname = (config?.recommendedCNAME?.sort((a, b) => a.rank - b.rank)[0]?.value ?? FALLBACK_CNAME).replace(/\.$/, "");
  const records: DnsRecord[] = [];
  if (domain === apex) {
    records.push({ type: "A", name: "@", value: ip, for: domain });
    records.push({ type: "CNAME", name: "www", value: cname, for: `www.${domain}` });
  } else {
    records.push({ type: "CNAME", name: recordName(domain, apex), value: cname, for: domain });
  }
  for (const v of verification) {
    if (v.type === "TXT") records.push({ type: "TXT", name: recordName(v.domain, apex), value: v.value, for: domain });
  }
  return records;
}
