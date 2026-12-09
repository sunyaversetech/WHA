import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { connectToDb } from "@/lib/db";
import FeedPlacement from "@/server/models/FeedPlacement.model";
import { checkPlacement, invalidResponse, placementViews, requireSuperAdmin } from "@/server/lib/feedAdmin";

type Ctx = { params: Promise<{ id: string }> };

const notFound = () => NextResponse.json({ message: "Placement not found" }, { status: 404 });

// PATCH changes any placement field; DELETE removes the placement.
export async function PATCH(req: Request, { params }: Ctx) {
  const auth = await requireSuperAdmin();
  if ("response" in auth) return auth.response;
  const { id } = await params;
  if (!mongoose.isValidObjectId(id)) return notFound();
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) return invalidResponse({ field: "body", message: "Send a JSON object" });
  await connectToDb();
  const current = await FeedPlacement.findById(id).lean<any>();
  if (!current) return notFound();
  const checked = await checkPlacement(body, current);
  if (!checked.ok) return invalidResponse(checked.error);
  const updated = await FeedPlacement.findByIdAndUpdate(id, { $set: checked.value }, { returnDocument: "after", runValidators: true }).lean<any>();
  if (!updated) return notFound();
  const [view] = await placementViews([updated]);
  return NextResponse.json({ data: view, message: "Placement updated" });
}

export async function DELETE(_req: Request, { params }: Ctx) {
  const auth = await requireSuperAdmin();
  if ("response" in auth) return auth.response;
  const { id } = await params;
  if (!mongoose.isValidObjectId(id)) return notFound();
  await connectToDb();
  const gone = await FeedPlacement.findByIdAndDelete(id).lean();
  if (!gone) return notFound();
  return NextResponse.json({ data: { id }, message: "Placement removed" });
}
