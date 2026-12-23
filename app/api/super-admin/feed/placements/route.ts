import { NextResponse } from "next/server";
import { connectToDb } from "@/lib/db";
import FeedPlacement from "@/server/models/FeedPlacement.model";
import { checkPlacement, invalidResponse, placementViews, requireSuperAdmin } from "@/server/lib/feedAdmin";

// Hand-picked cards for the What's On "Featured" carousel in the app.
// GET lists them all; POST adds one:
//   { tag: featured|new|sponsored|app_deal, kind: event|service, item_id,
//     pitch?, cities?, starts_at?, ends_at?, position?, active? }

export async function GET() {
  const auth = await requireSuperAdmin();
  if ("response" in auth) return auth.response;
  await connectToDb();
  const rows = await FeedPlacement.find({}).sort({ position: 1, createdAt: -1 }).lean<any[]>();
  return NextResponse.json({ data: await placementViews(rows) });
}

export async function POST(req: Request) {
  const auth = await requireSuperAdmin();
  if ("response" in auth) return auth.response;
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) return invalidResponse({ field: "body", message: "Send a JSON object" });
  await connectToDb();
  const checked = await checkPlacement(body, null);
  if (!checked.ok) return invalidResponse(checked.error);
  const created = await FeedPlacement.create({ ...checked.value, created_by: auth.userId });
  const [view] = await placementViews([created.toObject()]);
  return NextResponse.json({ data: view, message: "Placement added" }, { status: 201 });
}
