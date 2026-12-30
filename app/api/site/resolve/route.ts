import { NextResponse } from "next/server";
import { connectToDb } from "@/lib/db";
import Business from "@/server/models/Business.model";
import { isPubliclyVisible } from "@/server/lib/businessSetup";
import { hostOf } from "@/server/lib/siteHost";

/**
 * Which business website a custom domain shows: ?host=. Read by proxy.ts
 * (and cached there). Only a connected domain of a published website of a
 * live business answers a slug; everything else answers null. Not secret:
 * the same mapping is visible by visiting the domain.
 */
export async function GET(req: Request) {
  const host = hostOf(new URL(req.url).searchParams.get("host"));
  if (!host) return NextResponse.json({ slug: null }, { status: 400 });
  try {
    await connectToDb();
    const b: any = await Business.findOne({ "site.domain.name": host, "site.domain.status": "active", "site.published": true })
      .select("slug status verification isblocked")
      .lean();
    const slug = b && isPubliclyVisible(b) && !b.isblocked ? b.slug ?? String(b._id) : null;
    return NextResponse.json({ slug });
  } catch {
    return NextResponse.json({ slug: null }, { status: 500 });
  }
}
