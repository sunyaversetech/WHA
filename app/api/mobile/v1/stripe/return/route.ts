import { NextRequest, NextResponse } from "next/server";
import { appRedirect } from "@/server/lib/appLinks";

// Stripe sends people back to a web address after an ID check or payout setup.
// This one passes them on to the app, as
// <MOBILE_APP_SCHEME>://stripe-return?flow=...&business=...&result=...
// (scheme "whamobile" by default). It carries nothing secret: the app reads the
// outcome from the API afterwards.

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
  return appRedirect("stripe-return", { flow, business, result });
}
