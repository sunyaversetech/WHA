import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { connectToDb } from "@/lib/db";
import FeedCollection from "@/server/models/FeedCollection.model";
import { checkCollection, collectionView, invalidResponse, requireSuperAdmin } from "@/server/lib/feedAdmin";

type Ctx = { params: Promise<{ id: string }> };

const notFound = () => NextResponse.json({ message: "Collection not found" }, { status: 404 });

// PATCH changes any collection field (a new `rule` replaces the old one);
// DELETE removes the collection.
export async function PATCH(req: Request, { params }: Ctx) {
  const auth = await requireSuperAdmin();
  if ("response" in auth) return auth.response;
  const { id } = await params;
  if (!mongoose.isValidObjectId(id)) return notFound();
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) return invalidResponse({ field: "body", message: "Send a JSON object" });
  await connectToDb();
  const current = await FeedCollection.findById(id).lean<any>();
  if (!current) return notFound();
  const checked = await checkCollection(body, current);
  if (!checked.ok) return invalidResponse(checked.error);
  try {
    const updated = await FeedCollection.findByIdAndUpdate(id, { $set: checked.value }, { returnDocument: "after", runValidators: true }).lean<any>();
    if (!updated) return notFound();
    return NextResponse.json({ data: collectionView(updated), message: "Collection updated" });
  } catch (err: any) {
    if (err?.code === 11000) return invalidResponse({ field: "key", message: "A collection with this key already exists" }, 409);
    throw err;
  }
}

export async function DELETE(_req: Request, { params }: Ctx) {
  const auth = await requireSuperAdmin();
  if ("response" in auth) return auth.response;
  const { id } = await params;
  if (!mongoose.isValidObjectId(id)) return notFound();
  await connectToDb();
  const gone = await FeedCollection.findByIdAndDelete(id).lean();
  if (!gone) return notFound();
  return NextResponse.json({ data: { id }, message: "Collection removed" });
}
