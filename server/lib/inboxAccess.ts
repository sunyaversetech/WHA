import type { NextResponse } from "next/server";
import { requireMember, requireSignedIn } from "./mobileBusinessAuth";
import { mobileError } from "./mobileResponse";
import { isObjectIdString } from "./businessAccess";
import type { InboxOwner } from "./notify";

// Which inbox a request reads: the signed-in person's, or with ?business_id= /
// { business_id } that business's (any member; staff see the booking kinds).

export async function resolveInbox(
  req: Request,
  businessId: string | null | undefined,
): Promise<{ ok: true; owner: InboxOwner; personId: string } | { ok: false; response: NextResponse }> {
  if (businessId == null || businessId === "") {
    const signedIn = await requireSignedIn(req);
    if (!signedIn.ok) return signedIn;
    return { ok: true, owner: { user_id: signedIn.person.id }, personId: signedIn.person.id };
  }
  if (!isObjectIdString(businessId)) {
    return { ok: false, response: mobileError("business_id is not valid", 400, { field: "business_id" }, "VALIDATION_ERROR") };
  }
  const access = await requireMember(req, businessId, { allowBlocked: true });
  if (!access.ok) return access;
  return {
    ok: true,
    owner: { business_id: String(access.business._id), staff: access.role === "staff" },
    personId: access.person.id,
  };
}
