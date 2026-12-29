import mongoose, { Schema } from "mongoose";

// A marketing message an admin sends from the console: an inbox notice with a
// push, an email, or both, to people who agreed to offers and news
// (server/lib/campaigns.ts sends it).

export const CAMPAIGN_CHANNELS = ["inbox_push", "email"] as const;
export type CampaignChannel = (typeof CAMPAIGN_CHANNELS)[number];

export const CAMPAIGN_AUDIENCES = ["customers", "business_owners"] as const;
export type CampaignAudience = (typeof CAMPAIGN_AUDIENCES)[number];

export const CAMPAIGN_STATUSES = ["draft", "scheduled", "sending", "sent", "cancelled", "failed"] as const;
export type CampaignStatus = (typeof CAMPAIGN_STATUSES)[number];

/** Lengths that fit a phone's push notification. */
export const CAMPAIGN_LIMITS = { title: 80, message_title: 65, message_body: 180, link: 200, city: 60 } as const;

const CampaignSchema = new Schema(
  {
    /** Internal name, never shown to the people it is sent to. */
    title: { type: String, required: true, trim: true, maxlength: CAMPAIGN_LIMITS.title },
    message_title: { type: String, required: true, trim: true, maxlength: CAMPAIGN_LIMITS.message_title },
    message_body: { type: String, required: true, trim: true, maxlength: CAMPAIGN_LIMITS.message_body },
    /** A path inside the app or site, e.g. "/deals". */
    link: { type: String, default: null, maxlength: CAMPAIGN_LIMITS.link },
    channels: { type: [String], enum: CAMPAIGN_CHANNELS, required: true },
    audience: { type: String, enum: CAMPAIGN_AUDIENCES, required: true },
    /** Only people whose account has this city. Null: everywhere. */
    city: { type: String, default: null, maxlength: CAMPAIGN_LIMITS.city },
    /** When to send. Set to "now" when an admin sends straight away. */
    scheduled_at: { type: Date, default: null },
    status: { type: String, enum: CAMPAIGN_STATUSES, default: "draft", index: true },
    counts: {
      /** People the send has worked through. */
      targeted: { type: Number, default: 0 },
      inbox_sent: { type: Number, default: 0 },
      /** People with a phone registered for push, whose inbox notice was pushed. */
      push_sent: { type: Number, default: 0 },
      emails_sent: { type: Number, default: 0 },
      /** People in the audience who got nothing: a send failed, or the limit was reached. */
      skipped: { type: Number, default: 0 },
    },
    // Sending state. `cursor` is the last account worked through, so a send
    // that stops part-way carries on from there. `lock_id` and `locked_until`
    // make sure only one run sends a campaign at a time.
    cursor: { type: Schema.Types.ObjectId, default: null },
    lock_id: { type: String, default: null },
    locked_until: { type: Date, default: null },
    /** Times a run stopped on an error and was left to be carried on. */
    attempts: { type: Number, default: 0 },
    started_at: { type: Date },
    sent_at: { type: Date, default: null },
    created_by: { type: Schema.Types.ObjectId, ref: "User", required: true },
    created_by_name: { type: String, default: "" },
    error: { type: String, default: null, maxlength: 400 },
  },
  { timestamps: { createdAt: "created_at", updatedAt: "updated_at" } },
);

// "What is due?" for the scheduled job.
CampaignSchema.index({ status: 1, scheduled_at: 1 });
CampaignSchema.index({ created_at: -1 });

const Campaign = mongoose.models.Campaign || mongoose.model("Campaign", CampaignSchema);
export default Campaign;
