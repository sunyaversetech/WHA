import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/seo";

// Paths that must never be crawled at all — app internals, signed-in
// account areas and per-purchase receipts, with no content value.
//
// Everything else that shouldn't be *indexed* (auth, password reset,
// verification, blocked, unauthorized) uses a `noindex, follow` meta tag
// instead: Google can't see a noindex tag on a page it's blocked from
// crawling, so for search engines those two controls must never overlap
// on the same URL.
const PRIVATE_PATHS = [
  "/dashboard",
  "/dashboard/",
  "/super-admin",
  "/super-admin/",
  "/api/",
  "/activity",
  "/favorites",
  "/checkout/",
  "/pos/",
  "/v2.0",
];

// Google Calendar obeys robots.txt when someone adds a calendar by URL, so
// their private calendar address has to be allowed. It can't be found without
// its secret token, and is served with noindex.
const CALENDAR_FEEDS = "/api/calendar/feed/";

// AI/answer-engine crawlers don't build a search index that a noindex tag
// would keep a page out of — they just fetch. So for them the sign-in and
// account-recovery flows can simply be blocked as well.
const AI_PRIVATE_PATHS = [
  ...PRIVATE_PATHS,
  "/auth",
  "/auth/",
  "/forgot-password",
  "/reset-password",
  "/verify-code",
  "/verify-email",
  "/email-sent",
];

// Reputable AI, answer-engine and search crawlers WHA wants to be cited
// by. Listed explicitly (rather than relying on "*") so the intent is
// unambiguous to each vendor, and so tightening "*" later for some other
// reason can't silently cut WHA out of AI answers.
//   GPTBot / OAI-SearchBot / ChatGPT-User — OpenAI (training, ChatGPT
//     search index, and live fetches when a user asks ChatGPT)
//   PerplexityBot / Perplexity-User — Perplexity
//   ClaudeBot / Claude-SearchBot / Claude-User — Anthropic
//   Google-Extended — Gemini grounding/training control token
//   Applebot-Extended — Apple Intelligence control token
//   DuckAssistBot — DuckDuckGo's answer feature
const AI_AND_ANSWER_CRAWLERS = [
  "GPTBot",
  "OAI-SearchBot",
  "ChatGPT-User",
  "PerplexityBot",
  "Perplexity-User",
  "ClaudeBot",
  "Claude-SearchBot",
  "Claude-User",
  "Google-Extended",
  "Applebot-Extended",
  "DuckAssistBot",
];

// Bingbot also grounds Microsoft Copilot; Googlebot feeds AI Overviews.
const SEARCH_CRAWLERS = ["Googlebot", "Bingbot", "Applebot"];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      // A crawler that matches a named group ignores the "*" group
      // entirely, so every group repeats its own disallow list.
      { userAgent: SEARCH_CRAWLERS, allow: ["/", CALENDAR_FEEDS], disallow: PRIVATE_PATHS },
      { userAgent: AI_AND_ANSWER_CRAWLERS, allow: "/", disallow: AI_PRIVATE_PATHS },
      { userAgent: "*", allow: ["/", CALENDAR_FEEDS], disallow: PRIVATE_PATHS },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
