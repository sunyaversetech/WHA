import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { uploadToS3 } from "@/server/lib/function";
import { isBlogAdmin } from "@/server/lib/blogAuth";

export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!isBlogAdmin(session)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const formData = await req.formData();
    const file = formData.get("image") as File;

    if (!file) {
      return NextResponse.json({ error: "No image provided" }, { status: 400 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const uploadResult = await uploadToS3(buffer, file.name, file.type);

    return NextResponse.json({
      status: 200,
      message: "Image uploaded successfully",
      error: null,
      data: { url: uploadResult.Location },
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }
}
