import { NextRequest } from "next/server";
import { connectToDb } from "@/lib/db";
import BusinessMember from "@/server/models/BusinessMember.model";
import { mobileOk, mobileError } from "@/server/lib/mobileResponse";
import { requireSignedIn } from "@/server/lib/mobileBusinessAuth";
import { findInviteFor } from "@/server/lib/businessTeam";

type Props = { params: Promise<{ inviteId: string }> };

/** Turn the invite down. Body { token? }, as for accepting. */
export async function POST(req: NextRequest, { params }: Props) {
  try {
    await connectToDb();
    const { inviteId } = await params;
    const auth = await requireSignedIn(req);
    if (!auth.ok) return auth.response;

    const body = await req.json().catch(() => ({}));
    const found = await findInviteFor(auth.person, inviteId, body?.token);
    // An expired invite can still be cleared from the list.
    if (!found.ok && found.code !== "INVITE_EXPIRED") return mobileError(found.message, found.status, null, found.code);

    const done = await BusinessMember.updateOne(
      { _id: inviteId, status: "invited" },
      { $set: { status: "removed", invite_token_hash: null } },
    );
    if (!done.modifiedCount) return mobileError("Invite not found", 404, null, "INVITE_NOT_FOUND");
    return mobileOk({ declined: true });
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}
