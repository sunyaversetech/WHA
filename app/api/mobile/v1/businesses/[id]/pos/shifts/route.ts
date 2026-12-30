import { NextRequest } from "next/server";
import { connectToDb } from "@/lib/db";
import { mobileError, mobileOk } from "@/server/lib/mobileResponse";
import { requireMember } from "@/server/lib/mobileBusinessAuth";
import { listShifts, openShift } from "@/server/lib/posShifts";

type Props = { params: Promise<{ id: string }> };

/** The open shift, and past ones for owners and admins (see listShifts). Any member. */
export async function GET(req: NextRequest, { params }: Props) {
  try {
    await connectToDb();
    const { id } = await params;
    const access = await requireMember(req, id);
    if (!access.ok) return access.response;
    return mobileOk(await listShifts(access.business, access.role));
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}

/** Start a shift: { float_cents }. Any member; one open shift at a time. */
export async function POST(req: NextRequest, { params }: Props) {
  try {
    await connectToDb();
    const { id } = await params;
    const access = await requireMember(req, id);
    if (!access.ok) return access.response;
    const done = await openShift(access.business, access.person, await req.json().catch(() => null));
    if (!done.ok) return mobileError(done.message, done.status, { field: done.field }, done.code);
    return mobileOk({ shift: done.shift }, null, 201);
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}
