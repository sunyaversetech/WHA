import { NextRequest } from "next/server";
import { connectToDb } from "@/lib/db";
import { mobileOk, mobileError } from "@/server/lib/mobileResponse";
import { requireSignedIn } from "@/server/lib/mobileBusinessAuth";
import { removePasskey } from "@/server/lib/passkeys";
import { securitySummary } from "@/server/lib/accountSecurity";

type Props = { params: Promise<{ passkeyId: string }> };

/** Remove a passkey from the account (it stops working for log in). Answers with the security summary. */
export async function DELETE(req: NextRequest, { params }: Props) {
  try {
    await connectToDb();
    const signedIn = await requireSignedIn(req);
    if (!signedIn.ok) return signedIn.response;
    const { passkeyId } = await params;
    if (!(await removePasskey(signedIn.person.id, passkeyId))) {
      return mobileError("Passkey not found", 404, null, "PASSKEY_NOT_FOUND");
    }
    return mobileOk(await securitySummary(signedIn.person.id));
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}
