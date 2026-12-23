import { NextResponse } from "next/server";
import { connectToDb } from "@/lib/db";
import FeedCollection from "@/server/models/FeedCollection.model";
import { checkCollection, collectionView, invalidResponse, requireSuperAdmin } from "@/server/lib/feedAdmin";

// What's On collections in the app. GET lists them all; POST adds one:
//   { key, title, subtitle?, image?, icon?, color?, kind: rule|manual,
//     rule?: { kinds?, categories?, free_only?, in_app_only?, sort? },
//     items?: [{ kind: event|service, id, note? }], limit?, ranked?, cities?,
//     position?, active? }

export async function GET() {
  const auth = await requireSuperAdmin();
  if ("response" in auth) return auth.response;
  await connectToDb();
  const rows = await FeedCollection.find({}).sort({ position: 1, createdAt: 1 }).lean<any[]>();
  return NextResponse.json({ data: rows.map(collectionView) });
}

export async function POST(req: Request) {
  const auth = await requireSuperAdmin();
  if ("response" in auth) return auth.response;
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) return invalidResponse({ field: "body", message: "Send a JSON object" });
  await connectToDb();
  const checked = await checkCollection(body, null);
  if (!checked.ok) return invalidResponse(checked.error);
  try {
    const created = await FeedCollection.create(checked.value);
    return NextResponse.json({ data: collectionView(created.toObject()), message: "Collection added" }, { status: 201 });
  } catch (err: any) {
    if (err?.code === 11000) return invalidResponse({ field: "key", message: "A collection with this key already exists" }, 409);
    throw err;
  }
}
