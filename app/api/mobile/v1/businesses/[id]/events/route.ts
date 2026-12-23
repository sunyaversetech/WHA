import { NextRequest } from "next/server";
import { connectToDb } from "@/lib/db";
import { mobileOk, mobileError } from "@/server/lib/mobileResponse";
import { requireMember } from "@/server/lib/mobileBusinessAuth";
import { listOrganiserEvents } from "@/server/lib/eventOrganiser";

type Props = { params: Promise<{ id: string }> };

/** The business's events with sales: ?when=upcoming (default) | past (over, cancelled or archived). Any member. */
export async function GET(req: NextRequest, { params }: Props) {
  try {
    await connectToDb();
    const { id } = await params;
    const access = await requireMember(req, id);
    if (!access.ok) return access.response;
    const when = new URL(req.url).searchParams.get("when") ?? "upcoming";
    if (when !== "upcoming" && when !== "past") return mobileError('when must be "upcoming" or "past"', 400, { field: "when" }, "VALIDATION_ERROR");
    return mobileOk({ items: await listOrganiserEvents(String(access.business._id), when) });
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}
