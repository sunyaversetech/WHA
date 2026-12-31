import { NextRequest } from "next/server";
import { connectToDb } from "@/lib/db";
import { mobileError, mobileOk } from "@/server/lib/mobileResponse";
import { requireMember } from "@/server/lib/mobileBusinessAuth";
import { moveCash } from "@/server/lib/posShifts";

type Props = { params: Promise<{ id: string; shiftId: string }> };

/** Cash put in or taken out of the drawer (see moveCash). Any member. */
export async function POST(req: NextRequest, { params }: Props) {
  try {
    await connectToDb();
    const { id, shiftId } = await params;
    const access = await requireMember(req, id);
    if (!access.ok) return access.response;
    const done = await moveCash(access.business, shiftId, access.person, await req.json().catch(() => null));
    if (!done.ok) return mobileError(done.message, done.status, { field: done.field }, done.code);
    return mobileOk({ shift: done.shift });
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}
