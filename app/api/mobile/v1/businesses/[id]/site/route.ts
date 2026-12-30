import { NextRequest } from "next/server";
import { connectToDb } from "@/lib/db";
import Business from "@/server/models/Business.model";
import { mobileOk, mobileError } from "@/server/lib/mobileResponse";
import { OWNER_ADMIN, requireMember } from "@/server/lib/mobileBusinessAuth";
import { MAX_DOC_CHARS, siteView } from "@/server/lib/siteAdmin";
import { cleanDoc } from "@/lib/site/doc";

type Props = { params: Promise<{ id: string }> };

// The business's website (owners and admins): its saved draft, whether it's
// published, its addresses and its domain. Publishing is ./publish, uploads
// ./upload, the domain ./domain.

export async function GET(req: NextRequest, { params }: Props) {
  try {
    const { id } = await params;
    await connectToDb();
    const access = await requireMember(req, id, { roles: OWNER_ADMIN });
    if (!access.ok) return access.response;
    const view = await siteView(id);
    return view ? mobileOk(view) : mobileError("Business not found", 404, null, "BUSINESS_NOT_FOUND");
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}

/** { doc }: saves the draft. Visitors see it after the next publish. */
export async function PUT(req: NextRequest, { params }: Props) {
  try {
    const { id } = await params;
    await connectToDb();
    const access = await requireMember(req, id, { roles: OWNER_ADMIN });
    if (!access.ok) return access.response;
    const text = await req.text();
    if (text.length > MAX_DOC_CHARS) {
      return mobileError("This page is too large to save. Remove some sections or text.", 413, null, "TOO_LARGE");
    }
    let body: any = null;
    try {
      body = JSON.parse(text);
    } catch {
      return mobileError("Send a JSON body", 400, null, "INVALID_BODY");
    }
    if (!body?.doc || typeof body.doc !== "object") return mobileError("doc is required", 400, { field: "doc" }, "VALIDATION_ERROR");
    await Business.updateOne({ _id: id }, { $set: { "site.draft": cleanDoc(body.doc) } });
    const view = await siteView(id);
    return view ? mobileOk(view) : mobileError("Business not found", 404, null, "BUSINESS_NOT_FOUND");
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}
