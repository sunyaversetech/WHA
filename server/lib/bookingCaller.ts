import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { getAuthUserDetailed } from "./getAuthUser";
import { connectToDb } from "@/lib/db";
import User from "@/server/models/Auth.model";
import { EMBED_HEADER, verifyEmbedToken } from "./embed";

// Who is booking, for /api/bookings and /api/bookings/lock. The app signs in
// with a bearer token; the website keeps its session check exactly as before.
// The website widget (/embed) sends its own guest token in X-WHA-Embed: it
// names the customer and the one business they may book (server/lib/embed.ts).

export type EmbedCaller = { business_id: string; domain: string | null };

const refuse = (status: number, code: string, message: string) =>
  ({ ok: false as const, response: NextResponse.json({ success: false, code, message }, { status }) });

/** The widget's guest token on this request, checked against the account. */
export async function embedCaller(
  req: Request,
): Promise<{ ok: true; user: { id: string; email: string; name: string }; embed: EmbedCaller } | { ok: false; response: NextResponse }> {
  const claims = await verifyEmbedToken(req.headers.get(EMBED_HEADER));
  if (!claims) return refuse(401, "EMBED_SESSION_EXPIRED", "Your booking session has ended. Enter your details again.");
  await connectToDb();
  const u: any = await User.findById(claims.sub).select("name email isblocked deletedAt").lean();
  if (!u || u.deletedAt) return refuse(401, "ACCOUNT_NOT_FOUND", "Your booking session has ended. Enter your details again.");
  if (u.isblocked) return refuse(403, "ACCOUNT_BLOCKED", "This account can't make bookings.");
  return {
    ok: true,
    user: { id: String(u._id), email: u.email ?? "", name: u.name ?? "" },
    embed: { business_id: claims.business_id, domain: claims.domain },
  };
}

export function hasBearer(req: Request): boolean {
  return /^Bearer\s+\S/i.test(req.headers.get("authorization") ?? "");
}

export async function bookingCaller(
  req: Request,
): Promise<{ ok: true; user_id: string; viaBearer: boolean; embed?: EmbedCaller } | { ok: false; response: NextResponse }> {
  // The widget: treated like the app (it pays through a checkout), and tied
  // to its one business by the routes that read `embed`.
  if (req.headers.get(EMBED_HEADER)) {
    const guest = await embedCaller(req);
    if (!guest.ok) return guest;
    return { ok: true, user_id: guest.user.id, viaBearer: true, embed: guest.embed };
  }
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
