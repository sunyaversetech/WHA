import { connectToDb } from "@/lib/db";
import { resolveBusinessBySlugOrId } from "@/lib/resolve-business";
import Business from "@/server/models/Business.model";
import { Service } from "@/server/models/Service.model";
import { Employee } from "@/server/models/Employee.model";
import { bookingPolicyFor } from "@/server/lib/bookingRules";
import { payOptions } from "@/server/lib/bookingMoney";
import { cleanDomains } from "@/server/lib/embed";
import { SITE_URL } from "@/lib/seo";
import EmbedBooking, { type EmbedData, type EmbedService } from "@/components/Embed/EmbedBooking";
import EmbedShell from "@/components/Embed/EmbedShell";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ businessSlug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** "000000" or "#1A2b3c" to "#1a2b3c"; anything else is ignored. */
function hexColor(raw: string | undefined): string | null {
  const m = raw?.trim().match(/^#?([0-9a-fA-F]{6}|[0-9a-fA-F]{3})$/);
  if (!m) return null;
  const h = m[1].length === 3 ? m[1].split("").map((c) => c + c).join("") : m[1];
  return `#${h.toLowerCase()}`;
}

async function load(slug: string): Promise<EmbedData | { unavailable: string }> {
  try {
    await connectToDb();
    const found: any = await resolveBusinessBySlugOrId(slug);
    if (!found) return { unavailable: "Online booking isn't available for this business." };
    const gate = await bookingPolicyFor(String(found._id));
    if (!gate.ok) return { unavailable: "Online booking isn't available for this business right now." };

    const [biz, services] = await Promise.all([
      Business.findById(found._id).select("business_name slug image city_name embed").lean<any>(),
      Service.find({ business_id: String(found._id), is_active: true }).sort({ createdAt: -1 }).lean<any[]>(),
    ]);
    const memberIds = [...new Set(services.flatMap((s) => (s.assigned_employees ?? []).map(String)))];
    const members = memberIds.length
      ? await Employee.find({ _id: { $in: memberIds }, is_active: true }).select("full_name job_title image").lean<any[]>()
      : [];
    const memberById = new Map(members.map((m) => [String(m._id), m]));

    const list: EmbedService[] = services.map((s) => {
      const pay = payOptions(s);
      const staff = (s.assigned_employees ?? [])
        .map((id: any) => memberById.get(String(id)))
        .filter(Boolean)
        .map((m: any) => ({ id: String(m._id), name: m.full_name as string, title: (m.job_title as string) || null }));
      const byResource = s.service_type === "resource_based" || !(s.assigned_employees?.length > 0);
      return {
        id: String(s._id),
        name: s.name,
        description: s.description || null,
        category: s.category || null,
        price: Number(s.base_price) || 0,
        price_type: s.price_type ?? "Fixed",
        duration: Number(s.base_duration) || 0,
        open_ended: s.duration_type === "not_fixed",
        pay_methods: pay.methods,
        deposit_percent: pay.deposit_percent,
        max_quantity: byResource && s.service_type === "resource_based" ? Math.max(1, Number(s.max_concurrent_bookings) || 1) : 1,
        duration_blocks: s.service_type === "resource_based" && s.duration_type !== "not_fixed",
        members: gate.policy.customers_pick_member && !byResource && !s.allow_multiple_bookings ? staff : [],
      };
    });

    return {
      slug: biz?.slug ?? slug,
      name: biz?.business_name ?? "Book online",
      image: biz?.image ?? null,
      city: biz?.city_name ?? null,
      services: list,
      book_ahead_days: gate.policy.book_ahead_days,
      allowed_domains: cleanDomains(biz?.embed?.allowed_domains),
      site_url: SITE_URL,
    };
  } catch {
    return { unavailable: "The booking page couldn't load. Please try again in a moment." };
  }
}

export default async function EmbedPage({ params, searchParams }: Props) {
  const { businessSlug } = await params;
  const q = await searchParams;
  const theme = one(q.theme) === "dark" ? "dark" : "light";
  const primary = hexColor(one(q.primaryColor));
  const popup = one(q.mode) === "popup";
  const data = await load(businessSlug);

  return (
    <EmbedShell
      slug={"unavailable" in data ? businessSlug : data.slug}
      theme={theme}
      primary={primary}
      popup={popup}
      allowedDomains={"unavailable" in data ? [] : data.allowed_domains}
      siteUrl={SITE_URL}>
      {"unavailable" in data ? (
        <p className="m-0 py-10 text-center text-sm" style={{ color: "var(--e-muted)" }}>
          {data.unavailable}
        </p>
      ) : (
        <EmbedBooking data={data} serviceId={one(q.serviceId) ?? null} />
      )}
    </EmbedShell>
  );
}
