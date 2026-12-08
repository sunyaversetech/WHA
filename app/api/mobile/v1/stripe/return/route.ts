import { NextRequest, NextResponse } from "next/server";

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
  const configured = process.env.MOBILE_APP_SCHEME ?? "";
  const scheme = /^[a-z][a-z0-9+.-]*$/i.test(configured) ? configured : "whamobile";
  const target = `${scheme}://stripe-return?${new URLSearchParams({ flow, business, result })}`;
  return new NextResponse(null, { status: 302, headers: { Location: target, "Cache-Control": "no-store" } });
}
