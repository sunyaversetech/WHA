import { NextRequest } from "next/server";
import { connectToDb } from "@/lib/db";
import { mobileError, mobileOk } from "@/server/lib/mobileResponse";
import { OWNER_ADMIN, requireMember } from "@/server/lib/mobileBusinessAuth";
import { addReader, listReaders } from "@/server/lib/posReaders";

type Props = { params: Promise<{ id: string }> };

/** The card readers here, and whether the business can take card payments. Any member. */
export async function GET(req: NextRequest, { params }: Props) {
  try {
    await connectToDb();
    const { id } = await params;
    const access = await requireMember(req, id);
    if (!access.ok) return access.response;
    return mobileOk(await listReaders(access.business, access.role));
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}

/** Add a card reader (see addReader). Owners and admins. */
export async function POST(req: NextRequest, { params }: Props) {
  try {
    await connectToDb();
    const { id } = await params;
    const access = await requireMember(req, id, { roles: OWNER_ADMIN });
    if (!access.ok) return access.response;
    const done = await addReader(access.business, await req.json().catch(() => null));
    if (!done.ok) return mobileError(done.message, done.status, { field: done.field }, done.code);
    return mobileOk({ reader: done.reader }, null, 201);
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}
