// Words the campaigns screens share.

import { num } from "../console/format";
import type { Tone } from "../console/ui";
import type { Audience, Campaign, CampaignStatus, Channel } from "./api";

export const CHANNEL_LABEL: Record<Channel, string> = { inbox_push: "App notice and push", email: "Email" };
export const AUDIENCE_LABEL: Record<Audience, string> = { customers: "Customers", business_owners: "Business owners" };

export const STATUS: Record<CampaignStatus, { label: string; tone: Tone }> = {
  draft: { label: "Draft", tone: "grey" },
  scheduled: { label: "Scheduled", tone: "blue" },
  sending: { label: "Sending", tone: "amber" },
  sent: { label: "Sent", tone: "green" },
  cancelled: { label: "Cancelled", tone: "grey" },
  failed: { label: "Stopped", tone: "amber" },
};

export function dateTime(iso?: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("en-AU", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
}

/** One line on what a campaign's counts mean. */
export function resultText(c: Campaign): string {
  const parts: string[] = [];
  if (c.channels.includes("inbox_push")) parts.push(`${num(c.counts.inbox_sent)} app notices, ${num(c.counts.push_sent)} with a push`);
  if (c.channels.includes("email")) parts.push(`${num(c.counts.emails_sent)} emails`);
  return `${parts.join(" · ")}.${c.counts.skipped ? ` ${num(c.counts.skipped)} got nothing (a send failed, or the limit was reached).` : ""}`;
}
