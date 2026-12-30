import { NextRequest } from "next/server";
import { connectToDb } from "@/lib/db";
import { mobileOk, mobileError } from "@/server/lib/mobileResponse";
import { OWNER_ADMIN, requireMember } from "@/server/lib/mobileBusinessAuth";
import { UPLOAD_LIMITS, signUpload } from "@/server/lib/siteAdmin";

type Props = { params: Promise<{ id: string }> };

/**
 * { kind: "image" | "video", content_type, size }: a signed form the browser
 * posts the file to, straight to S3. Answers { url, fields, public_url }.
 */
export async function POST(req: NextRequest, { params }: Props) {
  try {
    const { id } = await params;
    await connectToDb();
    const access = await requireMember(req, id, { roles: OWNER_ADMIN });
    if (!access.ok) return access.response;
    const body = await req.json().catch(() => null);
    const kind = body?.kind === "video" ? "video" : body?.kind === "image" ? "image" : null;
    if (!kind) return mobileError("kind must be image or video", 400, { field: "kind" }, "VALIDATION_ERROR");
    const limit = UPLOAD_LIMITS[kind];
    const contentType = typeof body.content_type === "string" ? body.content_type.toLowerCase() : "";
    if (!(contentType in limit.types)) {
      const allowed = kind === "video" ? "MP4 or WebM" : "JPEG, PNG, WebP or AVIF";
      return mobileError(`Use a ${allowed} file.`, 400, { field: "content_type" }, "UNSUPPORTED_TYPE");
    }
    if (typeof body.size === "number" && body.size > limit.maxBytes) {
      return mobileError(`That file is too big. The limit is ${limit.maxBytes / 1048576} MB.`, 413, { field: "size" }, "TOO_LARGE");
    }
    const signed = await signUpload(id, kind, contentType);
    return signed ? mobileOk(signed) : mobileError("Unsupported file type", 400, null, "UNSUPPORTED_TYPE");
  } catch (error: any) {
    return mobileError(error.message || "Internal Server Error", 500);
  }
}
