import { connectToDb } from "@/lib/db";
import { NextResponse } from "next/server";
import { requireBusinessUser } from "@/server/lib/businessAuth";
import { writeBusiness } from "@/server/lib/businessAccess";

export async function POST(req: Request) {
  try {
    await connectToDb();
    const body = await req.json();
    // Was: any session, upserting a User with the session id. A business-mode
    // session's id can be a Business id, so write to the business instead.
    const auth = await requireBusinessUser(req);
    if (!auth.user) return auth.response;

    const updatedAbn = await writeBusiness(auth.user.id, {
      abn_number: body.abn_number,
    });

    return NextResponse.json(
      { data: updatedAbn, message: "ABN updated successfully" },
      { status: 200 },
    );
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }
}
