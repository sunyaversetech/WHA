import { NextRequest } from "next/server";
import { connectToDb } from "@/lib/db";
import Business from "@/server/models/Business.model";
import { mobileOk, mobileError } from "@/server/lib/mobileResponse";
import { OWNER_ADMIN, requireMember } from "@/server/lib/mobileBusinessAuth";
import { forgetSiteHost, siteView } from "@/server/lib/siteAdmin";
import { cleanDoc } from "@/lib/site/doc";

type Props = { params: Promise<{ id: string }> };

/** { published: true } puts the saved draft live; { published: false } takes the website offline. */
export async function POST(req: NextRequest, { params }: Props) {
  try {
    const { id } = await params;
    await connectToDb();
    const access = await requireMember(req, id, { roles: OWNER_ADMIN });
    if (!access.ok) return access.response;
    const body = await req.json().catch(() => null);
    if (typeof body?.published !== "boolean") {
      return mobileError("published must be true or false", 400, { field: "published" }, "VALIDATION_ERROR");
    }
    const before = await siteView(id);
    if (!before) return mobileError("Business not found", 404, null, "BUSINESS_NOT_FOUND");

    if (body.published) {
      if (!before.live) {
        return mobileError("Your business needs to be live on WHA before its website can go online.", 409, null, "BUSINESS_NOT_LIVE");
      }
      await Business.updateOne(
        { _id: id },
        { $set: { "site.live": cleanDoc(before.draft), "site.published": true, "site.published_at": new Date() } },
      );
    } else {
      await Business.updateOne({ _id: id }, { $set: { "site.published": false } });
    }
    await forgetSiteHost(before.domain?.name);
    return mobileOk(await siteView(id));
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}
