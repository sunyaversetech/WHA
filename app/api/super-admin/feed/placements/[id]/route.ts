import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { connectToDb } from "@/lib/db";
import FeedPlacement from "@/server/models/FeedPlacement.model";
import { checkPlacement, invalidResponse, placementViews, requireSuperAdmin } from "@/server/lib/feedAdmin";
import { recordAudit } from "@/server/lib/audit";
import { actorForId } from "@/server/lib/auditActor";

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
  await recordAudit(await actorForId(auth.userId), {
    area: "content",
    action: "placement.update",
    target: { type: "placement", id: view.id, label: view.item?.title ?? null },
    summary: `Changed the Featured carousel card for ${view.item?.title || `a ${view.kind}`}`,
    details: { changed: Object.keys(checked.value), active: view.active },
  });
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
  await recordAudit(await actorForId(auth.userId), {
    area: "content",
    action: "placement.delete",
    target: { type: "placement", id },
    summary: `Removed a ${(gone as any).kind ?? "card"} from the Featured carousel`,
    details: { tag: (gone as any).tag ?? null, kind: (gone as any).kind ?? null, item_id: (gone as any).item_id ? String((gone as any).item_id) : null },
  });
  return NextResponse.json({ data: { id }, message: "Placement removed" });
}
