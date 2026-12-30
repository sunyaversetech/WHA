import { Schema, model, models } from "mongoose";

// A business is its own record, owned by a person (a `User`). One person can own
// or belong to several businesses through `BusinessMember`. This replaces the
// old model where a business *was* a login account (`User.category: "business"`).
//
// Field naming: everything the website already reads from a business keeps the
// exact name it had on `User` (business_name, image, venue_images, city,
// location, phone_number, verified, isSponsor, …). Existing projections such as
// PUBLIC_BUSINESS_FIELDS and populate() calls therefore return the same shape
// when they read from here instead of from `User`, so the web frontend needs no
// change. Fields added for the mobile app use new names.
//
// Ids: a business migrated from a legacy business account keeps that account's
// `_id` (scripts/migrate-businesses.js), so every existing reference
// (Event.user, Service.business_id, Booking.business_id, …) stays valid without
// rewriting other collections. Businesses created after the migration get a
// fresh id.

export const BUSINESS_STATUSES = [
  "draft", // created, setup checklist in progress, only members can see it
  "in_review", // verification requested, waiting for a super-admin
  "live", // verified and visible in the marketplace
  "rejected", // verification refused; members can fix and resubmit
  "closed", // closed by the owner; hidden, data kept
] as const;
export type BusinessStatus = (typeof BUSINESS_STATUSES)[number];

export const BUSINESS_MODES = ["venue", "mobile"] as const;
export const BOOKING_MODELS = ["book", "listed"] as const;
export const PAUSE_KINDS = ["today", "tomorrow", "custom", "indef"] as const;

const BusinessSchema = new Schema(
  {
    // ---- Ownership and lifecycle (new) ----
    owner_id: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    status: { type: String, enum: BUSINESS_STATUSES, default: "draft", index: true },
    verification: {
      submitted_at: { type: Date, default: null },
      reviewed_at: { type: Date, default: null },
      reviewed_by: { type: Schema.Types.ObjectId, ref: "User", default: null },
      rejection_reason: { type: String, default: null },
      // True for businesses carried over from legacy business accounts, which
      // never went through the setup checklist.
      legacy: { type: Boolean, default: false },
    },
    went_live_at: { type: Date, default: null },
    closed_at: { type: Date, default: null },

    // ---- Legacy-compatible fields (same names as on User) ----
    // `category` is always "business": web code links organisers by it.
    category: { type: String, default: "business", immutable: true },
    // The account holder's display name, as `User.name` was for business
    // accounts. The business's own name is `business_name`.
    name: { type: String },
    // Public contact email for the business (not a login).
    email: { type: String, lowercase: true, trim: true },
    // Unique across Australia, as before. The partial filter keeps the index
    // from treating missing names as duplicates.
    business_name: { type: String, required: true, trim: true },
    slug: { type: String, index: true },
    business_type: {
      type: String,
      enum: ["employee_based", "item_based"],
      default: null,
    },
    business_category: { type: String },
    phone_number: { type: String },
    city: { type: String },
    city_name: { type: String },
    location: { type: String },
    longitude: { type: Number },
    latitude: { type: Number },
    geo: {
      type: { type: String, enum: ["Point"] },
      // No default: an empty array would break the 2dsphere index when a
      // business without coordinates is created by an upsert.
      coordinates: { type: [Number], default: undefined },
    },
    community: { type: [String], default: [] },
    image: { type: String },
    venue_images: { type: [String], default: [] },
    portfolio_images: { type: [String], default: [] },
    is24_7: { type: Boolean, default: false },
    schedule: { type: Schema.Types.Mixed, default: null },
    isblocked: { type: Boolean, default: false },
    abn_number: { type: String },
    seo_keywords: {
      type: [String],
      default: [],
      validate: {
        validator: (v: string[]) => v.length <= 10,
        message: "You can add up to 10 SEO keywords",
      },
    },
    seo_description: { type: String, maxlength: 200, default: "" },
    // Must equal (status === "live"). Code that still reads the boolean keeps
    // working; every status change must set both (one helper does this from
    // Phase 3 on, so no save hook is relied on: most updates here use
    // findByIdAndUpdate, which skips hooks).
    verified: { type: Boolean, default: false },
    isSponsor: { type: Boolean, default: false },
    // Mirrors User.deletedAt for a legacy business whose account was deleted,
    // so filters such as the sitemap's `deletedAt: null` keep hiding it.
    deletedAt: { type: Date, default: null },

    // ---- Profile (new, from the mobile app) ----
    mode: { type: String, enum: BUSINESS_MODES, default: "venue" },
    categories: { type: [String], default: [] },
    about: { type: String, maxlength: 1000, default: "" },
    website: { type: String },
    instagram: { type: String },
    parking_note: { type: String },
    // Mobile businesses ("I go to them"): where they work and what travel costs.
    service_area: {
      base_city: { type: String },
      travel_radius_km: { type: Number, default: null }, // null = whole city
      travel_fee: {
        kind: { type: String, enum: ["free", "flat", "per_km"], default: "free" },
        amount: { type: Number, default: 0 },
      },
    },

    // ---- How customers book (new) ----
    booking_model: { type: String, enum: BOOKING_MODELS, default: "book" },
    booking_link: { type: String }, // used when booking_model is "listed"
    booking_rules: {
      min_notice_minutes: { type: Number, default: 120 },
      book_ahead_days: { type: Number, default: 60 }, // null: no limit
      slot_interval_minutes: { type: Number, default: 15 },
      auto_confirm: { type: Boolean, default: true },
      customers_pick_member: { type: Boolean, default: true },
      walk_ins_welcome: { type: Boolean, default: true },
    },
    cancellation_policy: {
      free_until_hours: { type: Number, default: 24 },
      late_fee_percent: { type: Number, default: 50 },
      no_show_fee_percent: { type: Number, default: 100 },
      text: { type: String, default: "" },
    },
    pause: {
      kind: { type: String, enum: PAUSE_KINDS, default: null },
      from: { type: Date, default: null },
      to: { type: Date, default: null }, // null with kind "indef"
    },

    // ---- Money (new). Payouts go through Stripe Connect Express: WHA never
    // stores bank account numbers. ----
    payouts: {
      stripe_account_id: { type: String, default: null },
      charges_enabled: { type: Boolean, default: false },
      payouts_enabled: { type: Boolean, default: false },
      details_submitted: { type: Boolean, default: false },
      schedule: { type: String, enum: ["daily", "weekly", "monthly"], default: "weekly" },
    },
    gst_registered: { type: Boolean, default: false },

    // ---- Website widget (/embed/:slug): the websites allowed to show it ----
    embed: {
      allowed_domains: { type: [String], default: undefined },
    },

    // ---- Business website (<slug>.whaustralia.com or its own domain) ----
    // draft is what the editor saves; published is what visitors see. Both are
    // documents in lib/site/doc.ts's shape, cleaned with cleanDoc() on save.
    site: {
      published: { type: Boolean, default: false },
      draft: { type: Schema.Types.Mixed, default: undefined },
      live: { type: Schema.Types.Mixed, default: undefined },
      published_at: { type: Date, default: undefined },
      // The business's own domain. status: pending until DNS is right and
      // Vercel has verified it, then active (served and used as the address).
      domain: {
        name: { type: String, lowercase: true, trim: true, default: undefined },
        apex: { type: String, default: undefined },
        status: { type: String, enum: ["pending", "active"], default: undefined },
        records: { type: [Schema.Types.Mixed], default: undefined },
        problem: { type: String, default: undefined },
        added_at: { type: Date, default: undefined },
        checked_at: { type: Date, default: undefined },
        verified_at: { type: Date, default: undefined },
      },
    },

    // ---- Cached for the What's On feed (refreshed from reviews) ----
    rating_avg: { type: Number, default: null },
    review_count: { type: Number, default: 0 },
  },
  { timestamps: true },
);

BusinessSchema.index(
  { business_name: 1 },
  { unique: true, partialFilterExpression: { business_name: { $type: "string" } } },
);
BusinessSchema.index({ geo: "2dsphere" });
// One business per custom domain; also how proxy.ts finds the business for a host.
BusinessSchema.index(
  { "site.domain.name": 1 },
  { unique: true, partialFilterExpression: { "site.domain.name": { $type: "string" } } },
);
BusinessSchema.index({ status: 1, city: 1 });
BusinessSchema.index({ status: 1, categories: 1 });
BusinessSchema.index({ status: 1, went_live_at: -1 });

// Same rule as User: keep the GeoJSON point in step with lat/lng.
// GeoJSON coordinates are [longitude, latitude].
BusinessSchema.pre("save", async function () {
  if (this.latitude != null && this.longitude != null) {
    this.geo = { type: "Point", coordinates: [this.longitude, this.latitude] };
  } else {
    this.geo = undefined as any;
  }
});

const Business = models.Business || model("Business", BusinessSchema);

export default Business;
