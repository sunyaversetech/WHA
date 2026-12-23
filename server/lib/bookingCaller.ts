import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { getAuthUserDetailed } from "./getAuthUser";

// Who is booking, for /api/bookings and /api/bookings/lock. The app signs in
// with a bearer token; the website keeps its session check exactly as before.

export function hasBearer(req: Request): boolean {
  return /^Bearer\s+\S/i.test(req.headers.get("authorization") ?? "");
}

export async function bookingCaller(
  req: Request,
): Promise<{ ok: true; user_id: string; viaBearer: boolean } | { ok: false; response: NextResponse }> {
  if (hasBearer(req)) {
    const auth = await getAuthUserDetailed(req);
    if (!auth.user) {
      const status = auth.reason === "ACCOUNT_BLOCKED" ? 403 : 401;
      const message = auth.reason === "ACCOUNT_BLOCKED" ? "Your account has been blocked" : "You must be logged in";
      return { ok: false, response: NextResponse.json({ success: false, code: auth.reason, message }, { status }) };
    }
    return { ok: true, user_id: auth.user.id, viaBearer: true };
  }
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return {
      ok: false,
      response: NextResponse.json({ success: false, code: "UNAUTHORIZED", message: "You must be logged in" }, { status: 401 }),
    };
  }
  return { ok: true, user_id: session.user.id, viaBearer: false };
}
