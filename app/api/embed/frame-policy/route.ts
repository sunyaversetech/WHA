import { NextResponse } from "next/server";
import { connectToDb } from "@/lib/db";
import Business from "@/server/models/Business.model";
import { resolveBusinessBySlugOrId } from "@/lib/resolve-business";
import { cleanDomains } from "@/server/lib/embed";

/**
 * Which websites may show a business's booking widget: ?slug=. Read by
 * proxy.ts to set the frame-ancestors header on /embed/:slug. The list is
 * not a secret (it is sent to every browser in that header).
 */
export async function GET(req: Request) {
  const slug = new URL(req.url).searchParams.get("slug")?.trim();
  if (!slug) return NextResponse.json({ domains: [] }, { status: 400 });
  try {
    await connectToDb();
    const found: any = await resolveBusinessBySlugOrId(slug);
    if (!found) return NextResponse.json({ domains: [] });
    const biz: any = await Business.findById(found._id).select("embed").lean();
    return NextResponse.json({ domains: cleanDomains(biz?.embed?.allowed_domains) });
  } catch {
    return NextResponse.json({ domains: [] }, { status: 500 });
  }
}
