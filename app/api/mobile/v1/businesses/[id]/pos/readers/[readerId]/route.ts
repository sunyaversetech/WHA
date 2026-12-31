import { NextRequest } from "next/server";
import { connectToDb } from "@/lib/db";
import { mobileError, mobileOk } from "@/server/lib/mobileResponse";
import { OWNER_ADMIN, requireMember } from "@/server/lib/mobileBusinessAuth";
import { removeReader } from "@/server/lib/posReaders";

type Props = { params: Promise<{ id: string; readerId: string }> };

/** Remove a card reader. Owners and admins. */
export async function DELETE(req: NextRequest, { params }: Props) {
  try {
    await connectToDb();
    const { id, readerId } = await params;
    const access = await requireMember(req, id, { roles: OWNER_ADMIN });
    if (!access.ok) return access.response;
    const done = await removeReader(access.business, readerId);
    if (!done.ok) return mobileError(done.message, done.status, { field: done.field }, done.code);
    return mobileOk({ removed: done.removed });
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}
