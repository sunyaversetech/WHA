import { NextRequest, NextResponse } from "next/server";
import { appRedirect } from "@/server/lib/appLinks";

// The link in an invite email. Passes the invite on to the app as
// <MOBILE_APP_SCHEME>://invite?id=...&token=..., where the person signs in (or
// signs up) and accepts with POST /invites/:id/accept { token }.

export async function GET(req: NextRequest) {
  const id = req.nextUrl.searchParams.get("id") ?? "";
  const token = req.nextUrl.searchParams.get("token") ?? "";
  if (!/^[a-f0-9]{24}$/i.test(id) || !/^[A-Za-z0-9_-]{20,100}$/.test(token)) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  return appRedirect("invite", { id, token });
}
