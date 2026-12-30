import { NextResponse } from "next/server";
import { readSetting } from "@/server/lib/featureSwitches";

// Public settings the website reads: the banner message set in the admin
// console (Platform settings → Feature switches). No sign-in needed and
// nothing private here.
// GET → { data: { banner: { text, tone: "info" | "warning" } | null } }
// Cached for about a minute, so a change shows on the site within a minute
// or two.

export const dynamic = "force-dynamic";

export async function GET() {
  const [text, tone] = await Promise.all([readSetting("site.banner"), readSetting("site.banner_tone")]);
  const banner = text.trim() ? { text: text.trim(), tone: tone === "warning" ? ("warning" as const) : ("info" as const) } : null;
  return NextResponse.json(
    { data: { banner } },
    { headers: { "Cache-Control": "public, max-age=60, s-maxage=60, stale-while-revalidate=60" } },
  );
}
