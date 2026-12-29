import { connectToDb } from "@/lib/db";
import { getServerSession } from "next-auth";
import { NextRequest, NextResponse } from "next/server";
import { authOptions } from "../../../auth/[...nextauth]/route";
import { Deal } from "@/server/models/DealSchema.model";
import { recordAudit } from "@/server/lib/audit";
import { sessionActor } from "@/server/lib/auditActor";

type RouteContext = {
  params: Promise<{ id: string }>;
};
export async function POST(req: NextRequest, { params }: RouteContext) {
  try {
    await connectToDb();

    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id: dealId } = await params;
    const currentUserCategory = (session.user as any).category;

    if (currentUserCategory !== "super-admin") {
      return NextResponse.json(
        { error: "You are not authorized to delete this deal" },
        { status: 403 },
      );
    }

    const deleted = await Deal.findByIdAndDelete(dealId);
    if (deleted) {
      await recordAudit(sessionActor(session), {
        area: "content",
        action: "deal.delete",
        target: { type: "deal", id: String(deleted._id), label: deleted.title ?? null },
        summary: `Deleted the deal ${deleted.title || "(no title)"}`,
        details: { business_id: deleted.user ? String(deleted.user) : null },
      });
    }

    return NextResponse.json({ message: "Review deleted successfully" });
  } catch (error: any) {
    console.error("Delete Error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
