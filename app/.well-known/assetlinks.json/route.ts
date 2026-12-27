import { NextResponse } from "next/server";
import { androidFingerprints, androidPackage } from "@/server/lib/passkeys";

// Tells Android that the WHA app may use passkeys made for this domain. Needs
// ANDROID_APP_CERT_SHA256; until it's set the file names no app.
export const dynamic = "force-dynamic";

export function GET() {
  const fingerprints = androidFingerprints();
  return NextResponse.json(
    fingerprints.length
      ? [
          {
            relation: ["delegate_permission/common.get_login_creds"],
            target: { namespace: "android_app", package_name: androidPackage(), sha256_cert_fingerprints: fingerprints },
          },
        ]
      : [],
  );
}
