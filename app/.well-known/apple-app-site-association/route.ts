import { NextResponse } from "next/server";
import { appleTeamId, iosBundleId } from "@/server/lib/passkeys";

// Tells iOS that the WHA app may use passkeys made for this domain. Needs
// APPLE_TEAM_ID; until it's set the file names no app.
export const dynamic = "force-dynamic";

export function GET() {
  const team = appleTeamId();
  return NextResponse.json({ webcredentials: { apps: team ? [`${team}.${iosBundleId()}`] : [] } });
}
