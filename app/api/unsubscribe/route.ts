import { connectToDb } from "@/lib/db";
import User from "@/server/models/Auth.model";
import { isUnsubscribeToken } from "@/server/lib/unsubscribe";
import logger from "@/lib/logger";

// The unsubscribe link in WHA's marketing emails: /api/unsubscribe?u=<account id>&t=<signature>.
// Opening it (GET) shows a page with an "Unsubscribe" button; pressing it
// (POST) turns off "offers and news" for that account (email and push; the
// account has one setting for both). The click is asked for because mail
// scanners open links in emails by themselves, which must not unsubscribe
// anyone. POST also serves mail apps' one-click unsubscribe. No sign-in.

export const dynamic = "force-dynamic";

function page(title: string, text: string, status: number, action = ""): Response {
  const html = `<!doctype html>
<html lang="en-AU">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${title} · What's Happening Australia</title>
</head>
<body style="margin:0;background:#F4F7FC;font-family:system-ui,-apple-system,'Segoe UI',Roboto,Arial,sans-serif;color:#051E3A">
<main style="max-width:460px;margin:12vh auto 0;padding:32px 28px;background:#fff;border:1px solid #E8EDF5;border-radius:16px">
<p style="margin:0 0 12px;font-size:13px;font-weight:600;color:#5B6B82">What's Happening Australia</p>
<h1 style="margin:0 0 12px;font-size:24px;line-height:1.25">${title}</h1>
<p style="margin:0;font-size:16px;line-height:1.5;color:#33435A">${text}</p>
${action}
</main>
</body>
</html>`;
  return new Response(html, { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
}

const badLink = () =>
  page(
    "This link didn't work",
    "The unsubscribe link is incomplete or out of date. You can also turn off “Offers and news” in the WHA app, under Settings, Notifications.",
    400,
  );

/** The link from the email: asks for one click, changes nothing. */
export async function GET(req: Request): Promise<Response> {
  const q = new URL(req.url).searchParams;
  if (!isUnsubscribeToken(q.get("u") ?? "", q.get("t") ?? "")) return badLink();
  // The form posts back to this same address (id and signature stay in the query).
  const button = `<form method="post" style="margin:20px 0 0">
<button type="submit" style="height:46px;padding:0 22px;border:0;border-radius:999px;background:#051E3A;color:#fff;font-size:16px;font-weight:600;cursor:pointer">Unsubscribe</button>
</form>`;
  return page(
    "Unsubscribe from offers and news?",
    "We'll stop sending you offers and news by email and push. You'll still get messages about your own bookings and tickets.",
    200,
    button,
  );
}

export async function POST(req: Request): Promise<Response> {
  const q = new URL(req.url).searchParams;
  const userId = q.get("u") ?? "";
  if (!isUnsubscribeToken(userId, q.get("t") ?? "")) return badLink();
  try {
    await connectToDb();
    await User.updateOne({ _id: userId }, { $set: { marketing_opt_in: false, marketing_unsubscribed_at: new Date() } });
  } catch (err) {
    logger.error({ err }, "Unsubscribe failed");
    return page("Something went wrong", "We couldn't unsubscribe you just now. Please open the link again in a minute.", 500);
  }
  // The same words whether or not the account still exists.
  return page(
    "You're unsubscribed",
    "We won't send you offers and news by email or push any more. You'll still get messages about your own bookings and tickets. You can turn offers back on in the WHA app, under Settings, Notifications.",
    200,
  );
}

