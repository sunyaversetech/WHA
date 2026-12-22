import { NextRequest, NextResponse } from "next/server";
import { appRedirect, appReturnTarget, redirectTo } from "@/server/lib/appLinks";

// Stripe sends people back to a web address after an ID check or payout setup.
// This one passes them on to the app, as
// <MOBILE_APP_SCHEME>://stripe-return?flow=...&business=...&result=...
// (scheme "whamobile" by default), or to the return address the app asked for
// (`to`, e.g. Expo Go's exp:// address) when it is one the app can own. It
// carries nothing secret: the app reads the outcome from the API afterwards.

const FLOWS = new Set(["identity", "payouts"]);
const RESULTS = new Set(["done", "refresh"]);

export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  const flow = q.get("flow") ?? "";
  const result = q.get("result") ?? "";
  const business = q.get("business") ?? "";
  if (!FLOWS.has(flow) || !RESULTS.has(result) || !/^[a-f0-9]{24}$/i.test(business)) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  const to = appReturnTarget(q.get("to"));
  return to ? redirectTo(to, { flow, business, result }) : appRedirect("stripe-return", { flow, business, result });
}
